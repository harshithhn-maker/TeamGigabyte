// ============================================================
// Real-Time Telemetry Transport (Single-Leader SSE + Offline Fallback)
// ============================================================
(function (global) {
  const DM = (global.DM = global.DM || {});

  DM.Telemetry = {
    eventSource: null,
    localTimer: null,
    isLeader: false,
    channel: typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('dm_telemetry') : null,
    onUpdate: null,
    onToast: null,
    onTransportChange: null,
    mode: 'local', // 'sse' | 'local'
    seenToastIds: new Set(),

    isHttpOrigin() {
      return (
        typeof global.location !== 'undefined' &&
        (global.location.protocol === 'http:' || global.location.protocol === 'https:')
      );
    },

    connect(callbacks = {}) {
      this.onUpdate = callbacks.onUpdate || null;
      this.onToast = callbacks.onToast || null;
      this.onTransportChange = callbacks.onTransportChange || null;

      if (this.channel) {
        this.channel.onmessage = (ev) => {
          const msg = ev.data || {};
          if (msg.type === 'sse_payload' && !this.isLeader) {
            this.setMode('sse');
            this.stopLocalFallback();
            this.applyIncomingPayload(msg.payload);
          } else if (this.mode === 'local' && msg.snapshot) {
            DM.AppState.applySnapshot(msg.snapshot);
            if (typeof this.onUpdate === 'function') this.onUpdate();
          }
        };
      }

      if (this.isHttpOrigin() && typeof EventSource !== 'undefined') {
        const closeSse = () => this.closeSse();
        global.addEventListener('beforeunload', closeSse);
        global.addEventListener('pagehide', closeSse);
        this.connectHttpWithLeaderElection();
      } else {
        this.startLocalFallback();
      }
    },

    setMode(nextMode) {
      this.mode = nextMode;
      DM.AppState.transportMode = nextMode;
      if (typeof this.onTransportChange === 'function') {
        this.onTransportChange(nextMode);
      }
    },

    applyIncomingPayload(payload) {
      if (!payload) return;
      if (payload.snapshot) {
        DM.AppState.applySnapshot(payload.snapshot);
      }
      if (payload.toast && typeof this.onToast === 'function') {
        const tid = payload.toast.id;
        if (!tid || !this.seenToastIds.has(tid)) {
          if (tid) {
            this.seenToastIds.add(tid);
            if (this.seenToastIds.size > 120) {
              const oldest = this.seenToastIds.values().next().value;
              this.seenToastIds.delete(oldest);
            }
          }
          this.onToast(payload.toast.title, payload.toast.message, payload.toast.type);
        }
      }
      if (typeof this.onUpdate === 'function') {
        this.onUpdate();
      }
    },

    closeSse() {
      if (this.eventSource) {
        this.eventSource.close();
        this.eventSource = null;
      }
    },

    async connectHttpWithLeaderElection() {
      // Load current state immediately via short-lived HTTP request
      try {
        const res = await fetch('/api/state', { cache: 'no-store' });
        if (res.ok) {
          const snapshot = await res.json();
          this.setMode('sse');
          this.applyIncomingPayload({ snapshot });
        }
      } catch {
        this.startLocalFallback();
        return;
      }

      // Only one tab holds an open /api/stream SSE socket so HTTP/1.1's 6-socket limit never saturates
      if (typeof navigator !== 'undefined' && navigator.locks && typeof navigator.locks.request === 'function') {
        navigator.locks.request('dm_sse_leader', () => {
          this.isLeader = true;
          this.startSse();
          return new Promise(() => {
            // Keep lock held until tab closes or is unloaded
          });
        });
      } else {
        this.isLeader = true;
        this.startSse();
      }
    },

    startSse() {
      this.stopLocalFallback();
      this.closeSse();

      const es = new EventSource('/api/stream');
      this.eventSource = es;

      const connectGuard = setTimeout(() => {
        if (this.mode !== 'sse') {
          this.closeSse();
          this.startLocalFallback();
        }
      }, 2500);

      const handlePayload = (rawEvent) => {
        clearTimeout(connectGuard);
        try {
          const payload = JSON.parse(rawEvent.data);
          this.applyIncomingPayload(payload);
          if (this.channel && this.isLeader) {
            this.channel.postMessage({ type: 'sse_payload', payload });
          }
        } catch {
          // Ignore malformed keepalive frames
        }
      };

      es.addEventListener('open', () => {
        clearTimeout(connectGuard);
        this.setMode('sse');
      });
      es.addEventListener('snapshot', handlePayload);
      es.addEventListener('tick', handlePayload);

      es.onerror = () => {
        clearTimeout(connectGuard);
        this.closeSse();
        this.startLocalFallback();
      };
    },

    startLocalFallback() {
      this.setMode('local');
      if (this.localTimer) return;
      this.localTimer = setInterval(() => {
        if (!DM.AppState.isSimRunning) return;
        const events = DM.AppState.stepSimulation(Date.now());
        events.forEach((ev) => {
          DM.AppState.addLog(ev.message, ev.type);
          if (ev.type === 'missing' && typeof this.onToast === 'function') {
            this.onToast('Watchdog Alert!', `${ev.id} missed GPS heartbeat.`, 'missing');
          }
        });
        this.broadcastLocalSnapshot();
        if (typeof this.onUpdate === 'function') this.onUpdate();
      }, 1200);
    },

    stopLocalFallback() {
      if (this.localTimer) {
        clearInterval(this.localTimer);
        this.localTimer = null;
      }
    },

    broadcastLocalSnapshot() {
      if (this.channel && this.mode === 'local') {
        this.channel.postMessage({ snapshot: DM.AppState.getSnapshot() });
      }
    },

    async postJson(url, body = {}) {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || `Request failed (${res.status})`);
      }
      const data = await res.json();
      // Update immediately and share snapshot across follower tabs (SSE delivers toast once)
      if (data && data.snapshot) {
        this.applyIncomingPayload({ snapshot: data.snapshot, toast: data.toast });
        if (this.channel) {
          this.channel.postMessage({
            type: 'sse_payload',
            payload: { snapshot: data.snapshot }
          });
        }
      }
      return data;
    },

    async dispatchShipment(payload) {
      if (this.mode === 'sse') {
        return this.postJson('/api/shipments', payload);
      }
      const created = DM.AppState.addShipment(payload);
      const { nodes } = DM.AppState;
      DM.AppState.addLog(
        `Dispatched <strong>${created.id}</strong> (${payload.qty} ${created.product}) via ${created.modeLabel || 'Truck'} from ${nodes[payload.origin].name} to ${nodes[payload.dest].name}.`,
        payload.sdgOverrideFlag ? 'delay' : 'info'
      );
      this.broadcastLocalSnapshot();
      if (typeof this.onToast === 'function') {
        this.onToast('Shipment Dispatched', `${created.id} scheduled via ${payload.carrier}.`, 'info');
      }
      if (typeof this.onUpdate === 'function') this.onUpdate();
      return { shipment: created };
    },

    async poolOrder(parentShipmentId, payload) {
      if (this.mode === 'sse') {
        return this.postJson(`/api/shipments/${encodeURIComponent(parentShipmentId)}/pool`, payload);
      }
      const result = DM.AppState.poolOrder(parentShipmentId, payload);
      DM.AppState.addLog(
        `Pooled +${payload.qty} ${payload.product || result.shipment.product} onto <strong>${result.shipment.id}</strong> (${result.co2Saved} kg CO₂ saved).`,
        'reroute'
      );
      this.broadcastLocalSnapshot();
      if (typeof this.onToast === 'function') {
        this.onToast(`Pooled with ${result.shipment.id}`, `Saved ${result.co2Saved} kg CO₂ via trip consolidation.`, 'reroute');
      }
      if (typeof this.onUpdate === 'function') this.onUpdate();
      return result;
    },

    async setManualStatus(id, status, cityId) {
      if (this.mode === 'sse') {
        return this.postJson(`/api/shipments/${encodeURIComponent(id)}/status`, { status, cityId });
      }
      const s = DM.AppState.setManualStatus(id, status, cityId);
      if (!s) throw new Error(`Shipment ${id} not found.`);
      const cityLabel = cityId && DM.AppState.nodes[cityId] ? ` at ${DM.AppState.nodes[cityId].name}` : '';
      DM.AppState.addLog(`<strong>${s.id}</strong> updated to <b>${s.status}</b>${cityLabel}.`, 'info');
      this.broadcastLocalSnapshot();
      if (this.onToast) {
        this.onToast('Status Updated', `${s.id} → ${s.status}${cityLabel}.`, 'info');
      }
      if (this.onUpdate) this.onUpdate();
      return { shipment: s };
    },

    async sendShipmentAction(id, action) {
      if (this.mode === 'sse') {
        return this.postJson(`/api/shipments/${encodeURIComponent(id)}/action`, { action });
      }
      const s = DM.AppState.updateStatus(id, action);
      if (!s) return null;
      const { nodes } = DM.AppState;
      if (action === 'delay') {
        DM.AppState.addLog(`<strong>${s.id}</strong> marked <b>Delayed</b> on ${nodes[s.origin].short} → ${nodes[s.dest].short}.`, 'delay');
        if (this.onToast) this.onToast('Shipment Delayed', `${s.id} encountered transit/supplier delay.`, 'delay');
      } else if (action === 'missing') {
        DM.AppState.addLog(`ALERT: <strong>${s.id}</strong> flagged as <b>Missing Anomaly</b>! Telemetry signal lost.`, 'missing');
        if (this.onToast) this.onToast('Missing Paper Anomaly!', `${s.id} stopped reporting telemetry.`, 'missing');
      } else if (action === 'drop_heartbeat') {
        DM.AppState.addLog(`WARN: <strong>${s.id}</strong> entered GPS dead-zone (watchdog countdown started).`, 'delay');
        if (this.onToast) this.onToast('GPS Dead-Zone', `${s.id} stopped sending heartbeats (12s watchdog active).`, 'delay');
      } else if (action === 'reroute') {
        DM.AppState.addLog(`<strong>${s.id}</strong> <b>Rerouted</b> via optimized backup corridor (+18kg CO₂ saved).`, 'reroute');
        if (this.onToast) this.onToast('Shipment Rerouted', `${s.id} assigned to optimal alternate path.`, 'reroute');
      } else if (action === 'ping') {
        DM.AppState.addLog(`<strong>${s.id}</strong> GPS heartbeat verified (${s.lat}, ${s.lng}) — signal healthy.`, 'transit');
        if (this.onToast) this.onToast('GPS Heartbeat Restored', `${s.id} telemetry ping succeeded.`, 'info');
      } else if (action === 'deliver') {
        DM.AppState.addLog(`<strong>${s.id}</strong> <b>Delivered</b> to ${nodes[s.dest].name} (+${s.qty} reams).`, 'delivered');
        if (this.onToast) this.onToast('Delivery Confirmed', `${s.id} arrived at ${nodes[s.dest].name}.`, 'delivered');
      }
      this.broadcastLocalSnapshot();
      if (this.onUpdate) this.onUpdate();
      return { shipment: s };
    },

    async injectDisruption() {
      if (this.mode === 'sse') {
        return this.postJson('/api/disruption');
      }
      const candidates = DM.AppState.shipments.filter(
        (s) => s.status === 'In Transit' || s.status === 'Scheduled'
      );
      if (candidates.length === 0) {
        if (this.onToast) {
          this.onToast('No Eligible Shipments', 'Dispatch a new shipment to inject a disruption.', 'info');
        }
        return null;
      }
      const target = candidates[Math.floor(Math.random() * candidates.length)];
      const roll = Math.random();
      const action = roll > 0.65 ? 'missing' : roll > 0.35 ? 'drop_heartbeat' : 'delay';
      return this.sendShipmentAction(target.id, action);
    },

    async toggleSimulation() {
      if (this.mode === 'sse') {
        return this.postJson('/api/sim/toggle');
      }
      DM.AppState.isSimRunning = !DM.AppState.isSimRunning;
      DM.AppState.addLog(
        DM.AppState.isSimRunning
          ? 'Live telemetry simulation resumed.'
          : 'Live telemetry simulation paused by operator.',
        'info'
      );
      this.broadcastLocalSnapshot();
      if (this.onUpdate) this.onUpdate();
      return { isSimRunning: DM.AppState.isSimRunning };
    },

    async clearLogs() {
      if (this.mode === 'sse') {
        return this.postJson('/api/logs/clear');
      }
      DM.AppState.clearLogs();
      DM.AppState.addLog('Telemetry log cleared.', 'info');
      this.broadcastLocalSnapshot();
      if (this.onUpdate) this.onUpdate();
      return {};
    },

    async resetDemo() {
      if (this.mode === 'sse') {
        return this.postJson('/api/reset');
      }
      DM.AppState.reset();
      DM.AppState.addLog('Demo state reset to baseline Karnataka network.', 'info');
      this.broadcastLocalSnapshot();
      if (this.onToast) this.onToast('Demo Reset', 'Restored initial shipments and stock levels.', 'info');
      if (this.onUpdate) this.onUpdate();
      return { snapshot: DM.AppState.getSnapshot() };
    },

    async upsertRestockItem(payload) {
      if (this.mode === 'sse') {
        return this.postJson('/api/restock', payload);
      }
      const updated = DM.AppState.upsertRestockItem(payload);
      DM.AppState.addLog(`Restock threshold saved for <strong>${payload.product}</strong>.`, 'info');
      this.broadcastLocalSnapshot();
      if (this.onToast) this.onToast('Stock Count Saved', `${payload.product} updated.`, 'info');
      if (this.onUpdate) this.onUpdate();
      return { item: updated };
    },

    async logRestockUsage(restockId, qtyUsed) {
      if (this.mode === 'sse') {
        return this.postJson('/api/restock/usage', { restockId, qtyUsed });
      }
      const updated = DM.AppState.logRestockUsage(restockId, qtyUsed);
      if (!updated) throw new Error('Restock item not found.');
      DM.AppState.addLog(`Logged usage of <strong>${qtyUsed}</strong> units for ${updated.product}.`, 'info');
      this.broadcastLocalSnapshot();
      if (this.onToast) this.onToast('Usage Logged', `${updated.product}: avg ${updated.avgDailyUsage}/day.`, 'info');
      if (this.onUpdate) this.onUpdate();
      return { item: updated };
    },

    async updatePolicies(patch) {
      if (this.mode === 'sse') {
        return this.postJson('/api/policies', patch);
      }
      const policies = DM.AppState.updatePolicies(patch);
      if (
        DM.AppState.lastMemoDecision &&
        (String(DM.AppState.lastMemoDecision.meta?.matchedRule || '').startsWith('policy_priority_') ||
          String(DM.AppState.lastMemoDecision.action_taken || '').includes('operational policy priority'))
      ) {
        DM.AppState.lastMemoDecision = null;
      }
      DM.AppState.addLog(`Policies updated: priority=${policies.priority}, carbonCap=${policies.carbonCapKg}kg.`, 'reroute');
      this.broadcastLocalSnapshot();
      if (this.onToast) this.onToast('Policies Updated', `Priority: ${policies.priority} · CO₂ Cap: ${policies.carbonCapKg} kg.`, 'info');
      if (this.onUpdate) this.onUpdate();
      return { policies };
    },

    async rebalanceWarehouse(alertKey) {
      if (this.mode === 'sse') {
        return this.postJson('/api/warehouse/rebalance', { alertKey });
      }
      const alerts = DM.AppState.inventoryAlerts || DM.computeInventoryAlerts(DM.AppState, DM.AppState.policies);
      const target = (alertKey && alerts.find((a) => a.alertKey === alertKey)) || alerts[0];
      if (!target || !target.rebalancePlan) {
        throw new Error('No eligible surplus source branch above safety buffer.');
      }
      const created = DM.AppState.addShipment({
        origin: target.rebalancePlan.originId,
        dest: target.branchId,
        qty: target.qtyRecommended,
        productType: target.productType,
        product: target.product,
        skuId: target.skuId,
        modeId: target.rebalancePlan.route.modeId,
        carrier: 'Dunder Fleet Express'
      });
      created.alternatePath = target.rebalancePlan.route.path;
      DM.AppState.recomputeAlerts();
      DM.AppState.addLog(`Auto-Rebalance <strong>${created.id}</strong>: ${target.rebalancePlan.originName} → ${target.branchName}.`, 'reroute');
      this.broadcastLocalSnapshot();
      if (this.onToast) this.onToast('Auto-Rebalance Dispatched', `${created.id}: ${target.rebalancePlan.originName} → ${target.branchName}`, 'reroute');
      if (this.onUpdate) this.onUpdate();
      return { shipment: created };
    },

    async applyOptimizedRoute(shipmentId, routePlan) {
      if (this.mode === 'sse') {
        return this.postJson(`/api/shipments/${encodeURIComponent(shipmentId)}/apply-route`, { routePlan });
      }
      const res = DM.AppState.applyOptimizedRoute(shipmentId, { routePlan });
      DM.AppState.addLog(`<strong>${shipmentId}</strong> route optimized (${res.routePlan.pathLabels.join(' → ')}).`, 'reroute');
      this.broadcastLocalSnapshot();
      if (this.onToast) this.onToast(`Route Applied (${shipmentId})`, `${res.routePlan.pathLabels.join(' → ')}`, 'reroute');
      if (this.onUpdate) this.onUpdate();
      return res;
    },

    async submitMemo(memo) {
      if (this.mode === 'sse') {
        return this.postJson('/memo', { memo });
      }
      const startMs = Date.now();
      const beforeSnap = typeof DM.computeSdgBreakdown === 'function' ? DM.computeSdgBreakdown(DM.AppState) : null;
      const decision = DM.interpretMemoOffline(memo, DM.AppState);
      if (decision.status === 'ignored') {
        const ignored = {
          status: 'ignored',
          provider: 'Ignored',
          reason: decision.reason || DM.MEMO_IGNORE_REASON,
          thought: decision.thought,
          action_taken: decision.action_taken,
          affected_branches: [],
          sdg_delta: {},
          trace: decision.trace || [],
          meta: {
            latencyMs: Math.max(1, Date.now() - startMs),
            matchedRule: decision.matchedRule || 'relevance_guardrail',
            fallbackReason: 'Rejected locally at supply-chain relevance guardrail.'
          }
        };
        DM.AppState.lastMemoDecision = ignored;
        this.broadcastLocalSnapshot();
        if (this.onToast) this.onToast('Memo Ignored', ignored.reason, 'info');
        if (this.onUpdate) this.onUpdate();
        return ignored;
      }

      const exec = decision.execution || { type: 'none' };
      if (exec.type === 'apply_route' && exec.shipmentId) {
        DM.AppState.applyOptimizedRoute(exec.shipmentId, { routePlan: exec.routePlan });
      } else if (exec.type === 'rebalance' && exec.origin && exec.dest) {
        const created = DM.AppState.addShipment({
          origin: exec.origin,
          dest: exec.dest,
          qty: exec.qty,
          productType: exec.productType,
          product: exec.product,
          skuId: exec.skuId,
          modeId: exec.modeId,
          carrier: 'Dunder Fleet Express'
        });
        created.alternatePath = exec.alternatePath;
      } else if (exec.type === 'policy' && exec.patch) {
        DM.AppState.updatePolicies(exec.patch);
      }
      const afterSnap = typeof DM.computeSdgBreakdown === 'function' ? DM.computeSdgBreakdown(DM.AppState) : null;
      const clean = {
        status: 'executed',
        provider: decision.provider || 'Fallback (Rule-based)',
        thought: decision.thought,
        action_taken: decision.action_taken,
        affected_branches: decision.affected_branches || [],
        sdg_delta: decision.sdg_delta || {},
        trace: decision.trace || [],
        meta: {
          latencyMs: Math.max(1, Date.now() - startMs),
          matchedRule: decision.matchedRule || 'rule_engine',
          fallbackReason: 'Local telemetry fallback mode; used deterministic rule-based engine.',
          sdgComparison: beforeSnap && afterSnap
            ? {
                before: {
                  sdg9: Number(beforeSnap.sdg9.scorePct ?? 0),
                  sdg12: Number(beforeSnap.sdg12.total ?? 0),
                  sdg13: Number(beforeSnap.sdg13.totalKg ?? 0)
                },
                after: {
                  sdg9: Number(afterSnap.sdg9.scorePct ?? 0),
                  sdg12: Number(afterSnap.sdg12.total ?? 0),
                  sdg13: Number(afterSnap.sdg13.totalKg ?? 0)
                }
              }
            : null
        }
      };
      DM.AppState.lastMemoDecision = clean;
      DM.AppState.recomputeAlerts();
      this.broadcastLocalSnapshot();
      if (this.onToast) this.onToast('CP4 Agent Executed', clean.action_taken, 'reroute');
      if (this.onUpdate) this.onUpdate();
      return clean;
    }
  };
})(window);
