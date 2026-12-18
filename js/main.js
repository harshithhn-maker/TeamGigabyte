// ============================================================
// Application Boot, Event Bindings & 3s Auto-Refresh Wiring
// ============================================================
(function (global) {
  const DM = (global.DM = global.DM || {});
  const { AppState, UI, Map: NetworkMap, Telemetry } = DM;

  UI.onShipmentAction = (id, action) => {
    Telemetry.sendShipmentAction(id, action).catch((err) => {
      UI.showToast('Action Error', err.message, 'missing');
    });
  };

  UI.onRebalanceAlert = (alertKey) => {
    Telemetry.rebalanceWarehouse(alertKey).catch((err) => {
      UI.showToast('Rebalance Error', err.message, 'missing');
    });
  };

  // CP4 Policy Controls, Route Optimizer & Memo Agent Bindings
  function readPolicyFormValues() {
    return {
      priority: document.getElementById('cp4PolicyPriority').value,
      maxBudgetPerTransfer: parseInt(document.getElementById('cp4PolicyMaxBudget').value, 10) || 15000,
      carbonCapKg: parseInt(document.getElementById('cp4PolicyCarbonCap').value, 10) || 120,
      autoFlagHeartbeat: document.getElementById('cp4PolicyWatchdog').checked,
      preferPooling: document.getElementById('cp4PolicyPool').checked,
      criticalVendorGuardrail: document.getElementById('cp4PolicyBackupVendor').checked,
      autoSimulateUsage: document.getElementById('cp4PolicyAutoBurn').checked
    };
  }
  ['cp4PolicyPriority', 'cp4PolicyMaxBudget', 'cp4PolicyCarbonCap', 'cp4PolicyWatchdog', 'cp4PolicyPool', 'cp4PolicyBackupVendor', 'cp4PolicyAutoBurn'].forEach((id) => {
    document.getElementById(id).addEventListener('change', () => {
      Telemetry.updatePolicies(readPolicyFormValues()).catch((err) => {
        UI.showToast('Policy Error', err.message, 'missing');
      });
    });
  });

  document.getElementById('cp4OptimizerShipSelect').addEventListener('change', () => {
    UI.renderCp4Preview();
  });

  document.getElementById('cp4ApplyRouteBtn').addEventListener('click', () => {
    const shipId = document.getElementById('cp4ApplyRouteBtn').dataset.shipId;
    if (!shipId) return;
    Telemetry.applyOptimizedRoute(shipId).catch((err) => {
      UI.showToast('Optimizer Error', err.message, 'missing');
    });
  });

  document.getElementById('cp4MemoForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const input = document.getElementById('cp4MemoInput');
    const memo = (input.value || '').trim();
    try {
      const res = await Telemetry.submitMemo(memo);
      if (!res || res.status !== 'ignored') {
        input.value = '';
      }
    } catch (err) {
      UI.showToast('Agent Error', err.message, 'missing');
    }
  });

  NetworkMap.onOpenTracking = (shipmentId) => {
    UI.openTrackingDrawer(shipmentId);
  };

  document.getElementById('toggleSimBtn').addEventListener('click', () => {
    Telemetry.toggleSimulation().catch((err) => {
      UI.showToast('Telemetry Error', err.message, 'missing');
    });
  });

  document.getElementById('injectDisruptionBtn').addEventListener('click', () => {
    Telemetry.injectDisruption().catch((err) => {
      UI.showToast('Disruption Error', err.message, 'missing');
    });
  });

  document.getElementById('resetDemoBtn').addEventListener('click', () => {
    UI.closeTrackingDrawer();
    NetworkMap.closeInspector();
    Telemetry.resetDemo().catch((err) => {
      UI.showToast('Reset Error', err.message, 'missing');
    });
  });

  document.getElementById('clearLogBtn').addEventListener('click', () => {
    Telemetry.clearLogs().catch((err) => {
      UI.showToast('Log Error', err.message, 'missing');
    });
  });

  document
    .getElementById('closeInspectorBtn')
    .addEventListener('click', () => NetworkMap.closeInspector());

  document
    .getElementById('closeDrawerBtn')
    .addEventListener('click', () => UI.closeTrackingDrawer());

  document.getElementById('drawerShipmentSelect').addEventListener('change', (e) => {
    if (e.target.value) {
      UI.openTrackingDrawer(e.target.value);
    }
  });

  document.getElementById('mapModeGeoBtn').addEventListener('click', () => {
    NetworkMap.setMode('geo');
  });

  document.getElementById('mapModeSvgBtn').addEventListener('click', () => {
    NetworkMap.setMode('svg');
  });

  document.getElementById('mapZoomLockBtn').addEventListener('click', () => {
    NetworkMap.toggleZoomLock();
  });

  document.getElementById('mapMaximizeBtn').addEventListener('click', () => {
    NetworkMap.toggleMaximize();
  });

  document.getElementById('mapBackdrop').addEventListener('click', () => {
    NetworkMap.toggleMaximize(false);
  });

  document.getElementById('trackByIdForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const input = document.getElementById('trackIdInput');
    const query = (input.value || '').trim().toUpperCase();
    if (!query) {
      UI.showToast('Enter Tracking ID', 'Type a shipment ID such as DM-101.', 'info');
      return;
    }
    const match = AppState.shipments.find((s) => s.id.toUpperCase() === query);
    if (!match) {
      UI.showToast('Shipment Not Found', `No shipment found with ID "${query}".`, 'missing');
      return;
    }
    UI.openTrackingDrawer(match.id);
  });

  // Product cascading dropdowns (New Shipment + Stock Count Entry + Usage Logging)
  UI.populateProductDropdowns('formProductType', 'formProduct');
  UI.populateProductDropdowns('restockProductType', 'restockProduct');
  UI.populateProductDropdowns('usageProductType', 'usageProduct');
  UI.populateTransportModeDropdown();
  UI.syncRestockForms('restock', true);

  document.getElementById('branchViewSelect').addEventListener('change', (e) => {
    UI.selectBranch(e.target.value || null);
  });
  document.getElementById('branchBackGlobalBtn').addEventListener('click', () => {
    UI.selectBranch(null);
  });

  // Checkpoint View Switcher Bindings
  document.querySelectorAll('#checkpointTabBar [data-cp-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      UI.setCheckpointView(btn.dataset.cpTab || 'all');
    });
  });
  UI.setCheckpointView('all');

  // SDG Breakdown Modal Bindings
  document.getElementById('sdg9Card').addEventListener('click', () => UI.openSdgModal('sdg9'));
  document.getElementById('sdg12Card').addEventListener('click', () => UI.openSdgModal('sdg12'));
  document.getElementById('sdg13Card').addEventListener('click', () => UI.openSdgModal('sdg13'));
  document.getElementById('closeSdgModalBtn').addEventListener('click', () => UI.closeSdgModal());
  document.getElementById('closeSdgModalFooterBtn').addEventListener('click', () => UI.closeSdgModal());
  document.getElementById('sdgBreakdownModal').addEventListener('click', (e) => {
    if (e.target.id === 'sdgBreakdownModal') UI.closeSdgModal();
  });

  document.getElementById('cp4MemoProviderBadge').addEventListener('click', () => {
    if (DM.AppState.lastMemoDecision) UI.openCp4Modal('provider');
  });
  document.getElementById('closeCp4ModalBtn').addEventListener('click', () => UI.closeCp4Modal());
  document.getElementById('closeCp4ModalFooterBtn').addEventListener('click', () => UI.closeCp4Modal());
  document.getElementById('cp4DetailModal').addEventListener('click', (e) => {
    if (e.target.id === 'cp4DetailModal') UI.closeCp4Modal();
  });

  document.getElementById('formProductType').addEventListener('change', () => {
    UI.populateProductDropdowns('formProductType', 'formProduct');
    UI.renderPreOrderPreview();
  });

  // Synchronized Restock & Usage Planner Controls
  document.getElementById('restockSearchInput').addEventListener('input', (e) => {
    UI.restockSearchQuery = e.target.value || '';
    UI.renderRestock();
  });
  document.getElementById('restockBranchFilter').addEventListener('change', (e) => {
    UI.restockBranchFilter = e.target.value || 'All';
    UI.renderRestock();
  });
  document.getElementById('restockActionOnlyBtn').addEventListener('click', () => {
    UI.restockActionOnly = true;
    UI.renderRestock();
  });
  document.getElementById('restockShowAllBtn').addEventListener('click', () => {
    UI.restockActionOnly = false;
    UI.renderRestock();
  });
  document.getElementById('restockBranch').addEventListener('change', () => UI.syncRestockForms('restock', true));
  document.getElementById('restockProductType').addEventListener('change', () => UI.syncRestockForms('restock', true));
  document.getElementById('restockProduct').addEventListener('change', () => UI.syncRestockForms('restock', true));
  document.getElementById('usageBranch').addEventListener('change', () => UI.syncRestockForms('usage', true));
  document.getElementById('usageProductType').addEventListener('change', () => UI.syncRestockForms('usage', true));
  document.getElementById('usageProduct').addEventListener('change', () => UI.syncRestockForms('usage', true));

  // Supplier Scorecard Sortable Column Headers (CP3)
  document.querySelectorAll('.supplier-sort-th').forEach((th) => {
    th.addEventListener('click', () => {
      const key = th.dataset.sortSupplier;
      if (!key) return;
      if (UI.supplierSortKey === key) {
        UI.supplierSortDir = UI.supplierSortDir === 'asc' ? 'desc' : 'asc';
      } else {
        UI.supplierSortKey = key;
        UI.supplierSortDir = key === 'name' ? 'asc' : 'desc';
      }
      UI.renderSupplierScorecard();
    });
  });

  // New Shipment Modal Bindings + Live Route Preview Map
  const modal = document.getElementById('newShipmentModal');
  const formError = document.getElementById('formError');
  const formOrigin = document.getElementById('formOrigin');
  const formDest = document.getElementById('formDest');
  const formExpectedDate = document.getElementById('formExpectedDate');

  function syncExpectedDateBounds() {
    const todayStr = new Date().toISOString().slice(0, 10);
    formExpectedDate.min = todayStr;
    if (!formExpectedDate.value || formExpectedDate.value < todayStr) {
      formExpectedDate.value = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
    }
  }
  syncExpectedDateBounds();

  const refreshDispatchPreview = () => {
    if (formOrigin.value && formDest.value) {
      NetworkMap.renderDispatchPreview(formOrigin.value, formDest.value);
    }
    UI.renderPreOrderPreview();
  };

  const closeModal = () => {
    modal.classList.add('hidden');
    formError.classList.add('hidden');
  };

  document.getElementById('openModalBtn').addEventListener('click', () => {
    syncExpectedDateBounds();
    UI.populateTransportModeDropdown();
    modal.classList.remove('hidden');
    refreshDispatchPreview();
  });
  document.getElementById('closeModalBtn').addEventListener('click', closeModal);
  document.getElementById('cancelModalBtn').addEventListener('click', closeModal);
  modal.addEventListener('click', (e) => {
    if (e.target === modal) closeModal();
  });
  formOrigin.addEventListener('change', refreshDispatchPreview);
  formDest.addEventListener('change', refreshDispatchPreview);
  document.getElementById('formProduct').addEventListener('change', () => UI.renderPreOrderPreview());
  document.getElementById('formQty').addEventListener('input', () => UI.renderPreOrderPreview());
  document.getElementById('formMode').addEventListener('change', () => UI.renderPreOrderPreview());

  async function submitNewOrder({ sdgOverrideFlag = false } = {}) {
    const productType = document.getElementById('formProductType').value;
    const product = document.getElementById('formProduct').value;
    const skuId = DM.resolveSku ? DM.resolveSku(product, productType) : 'SKU-A4';
    const origin = formOrigin.value;
    const dest = formDest.value;
    const qty = parseInt(document.getElementById('formQty').value, 10) || 1;
    const modeId = document.getElementById('formMode').value || 'medium_truck';
    const carrier = document.getElementById('formCarrier').value;
    const expectedDelivery = formExpectedDate.value;
    const todayStr = new Date().toISOString().slice(0, 10);

    if (!origin || !dest) {
      formError.textContent = 'Please select both origin and destination branches.';
      formError.classList.remove('hidden');
      return;
    }

    if (origin === dest) {
      formError.textContent = 'Origin and destination branches must be different.';
      formError.classList.remove('hidden');
      return;
    }

    if (!expectedDelivery || expectedDelivery < todayStr) {
      formError.textContent = 'Expected delivery date must be today or later.';
      formError.classList.remove('hidden');
      return;
    }

    const availableStock = AppState.nodes[origin]?.stock ?? 0;
    if (qty > availableStock) {
      formError.textContent = `Insufficient stock at ${AppState.nodes[origin].name} (${availableStock.toLocaleString()} available).`;
      formError.classList.remove('hidden');
      return;
    }

    const mode = (AppState.transportModes || DM.TRANSPORT_MODES || {})[modeId];
    if (mode && qty > mode.capacityReams) {
      formError.textContent = `Quantity ${qty} exceeds ${mode.label} capacity (${mode.capacityReams} reams). Select Heavy Freight / Rail or lower quantity.`;
      formError.classList.remove('hidden');
      return;
    }

    try {
      await Telemetry.dispatchShipment({
        origin,
        dest,
        qty,
        productType,
        product,
        skuId,
        modeId,
        carrier,
        expectedDelivery,
        sdgOverrideFlag
      });
      closeModal();
    } catch (err) {
      formError.textContent = err.message;
      formError.classList.remove('hidden');
    }
  }

  document.getElementById('poolOfferBtn').addEventListener('click', async () => {
    const btn = document.getElementById('poolOfferBtn');
    const poolId = btn.dataset.poolId;
    if (!poolId) return;
    const productType = document.getElementById('formProductType').value;
    const product = document.getElementById('formProduct').value;
    const skuId = DM.resolveSku ? DM.resolveSku(product, productType) : 'SKU-A4';
    const qty = parseInt(document.getElementById('formQty').value, 10) || 1;
    try {
      await Telemetry.poolOrder(poolId, { qty, productType, product, skuId });
      closeModal();
    } catch (err) {
      formError.textContent = err.message;
      formError.classList.remove('hidden');
    }
  });

  document.getElementById('carbonSwitchGreenerBtn').addEventListener('click', () => {
    const preview = UI.renderPreOrderPreview();
    if (!preview) return;
    const c = preview.carbonAlert;
    if (c && c.kind === 'pool' && c.poolShipmentId) {
      document.getElementById('poolOfferBtn')?.click();
      return;
    }
    const targetModeId = (c && c.greenerModeId) || (preview.nextGreenerMode && preview.nextGreenerMode.modeId);
    if (targetModeId) {
      const modeSelect = document.getElementById('formMode');
      modeSelect.value = targetModeId;
      const modeLabel = (c && (c.targetLabel || c.greenerLabel)) || (preview.nextGreenerMode && preview.nextGreenerMode.label) || targetModeId;
      UI.renderPreOrderPreview();
      UI.showToast('Switched Mode', `Selected greener transport: ${modeLabel}.`, 'delivered');
    }
  });

  document.getElementById('carbonOverrideBtn').addEventListener('click', () => {
    submitNewOrder({ sdgOverrideFlag: true });
  });

  UI.onPrefillOrder = ({ dest, productType, product, qty }) => {
    syncExpectedDateBounds();
    UI.populateProductDropdowns('formProductType', 'formProduct', productType, product);
    const reqQty = Math.max(1, qty || 25);
    const skuId = DM.resolveSku ? DM.resolveSku(product, productType) : null;
    const bestSource = typeof DM.pickBestSurplusOrigin === 'function'
      ? DM.pickBestSurplusOrigin(dest, skuId, product, reqQty, AppState, AppState.policies)
      : null;
    UI.populateTransportModeDropdown(bestSource && bestSource.route ? bestSource.route.modeId : undefined);
    formOrigin.value = bestSource ? bestSource.originId : (dest === 'central' ? 'mysuru' : 'central');
    formDest.value = dest;
    document.getElementById('formQty').value = reqQty;
    modal.classList.remove('hidden');
    refreshDispatchPreview();
  };

  document.getElementById('newShipmentForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    await submitNewOrder({ sdgOverrideFlag: false });
  });

  // Update Status Modal Bindings
  const updateModal = document.getElementById('updateStatusModal');
  const updateError = document.getElementById('updateFormError');
  const closeUpdateModal = () => {
    updateModal.classList.add('hidden');
    updateError.classList.add('hidden');
  };

  document.getElementById('openUpdateModalBtn').addEventListener('click', () => {
    UI.populateUpdateModalOptions();
    updateModal.classList.remove('hidden');
  });
  document
    .getElementById('updateShipmentSelect')
    .addEventListener('change', () => UI.syncUpdateModalLockState());
  document.getElementById('closeUpdateModalBtn').addEventListener('click', closeUpdateModal);
  document.getElementById('cancelUpdateModalBtn').addEventListener('click', closeUpdateModal);
  updateModal.addEventListener('click', (e) => {
    if (e.target === updateModal) closeUpdateModal();
  });

  document.getElementById('updateStatusForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const id = document.getElementById('updateShipmentSelect').value;
    const status = document.getElementById('updateStatusSelect').value;
    const cityId = document.getElementById('updateCitySelect').value || null;

    if (!id) {
      updateError.textContent = 'Please select a shipment.';
      updateError.classList.remove('hidden');
      return;
    }

    try {
      await Telemetry.setManualStatus(id, status, cityId);
      closeUpdateModal();
    } catch (err) {
      updateError.textContent = err.message;
      updateError.classList.remove('hidden');
    }
  });

  // Restock & Usage Forms
  document.getElementById('restockEntryForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await Telemetry.upsertRestockItem({
        branchId: document.getElementById('restockBranch').value,
        productType: document.getElementById('restockProductType').value,
        product: document.getElementById('restockProduct').value,
        stockOnHand: parseInt(document.getElementById('restockStockInput').value, 10) || 0,
        deliveryDays: parseInt(document.getElementById('restockDeliveryDays').value, 10) || 2,
        safetyDays: parseInt(document.getElementById('restockSafetyDays').value, 10) || 2
      });
      UI.flashInlineFeedback('restockSaveFeedback', '✓ Stock count saved');
    } catch (err) {
      UI.showToast('Restock Error', err.message, 'missing');
    }
  });

  document.getElementById('usageLogForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const branchId = document.getElementById('usageBranch').value;
      const product = document.getElementById('usageProduct').value;
      const restockId = `${branchId}::${product}`;
      const qtyUsed = parseInt(document.getElementById('usageQtyInput').value, 10);
      if (!Number.isFinite(qtyUsed) || qtyUsed <= 0) {
        UI.showToast('Invalid Usage', 'Usage quantity must be a positive number (> 0).', 'missing');
        return;
      }
      await Telemetry.logRestockUsage(restockId, qtyUsed);
      UI.flashInlineFeedback('usageSaveFeedback', `✓ Logged ${qtyUsed} units usage (stock preserved)`);
    } catch (err) {
      UI.showToast('Usage Error', err.message, 'missing');
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeModal();
      closeUpdateModal();
      UI.closeSdgModal();
      UI.closeCp4Modal();
      UI.closeTrackingDrawer();
      NetworkMap.closeInspector();
      if (NetworkMap.isMaximized) {
        NetworkMap.toggleMaximize(false);
      }
    }
  });

  // Automatic 3-second UI refresh timer (keeps follower tabs & timestamps fresh every 3s)
  setInterval(async () => {
    if (Telemetry.mode === 'sse' && !Telemetry.isLeader) {
      try {
        const res = await fetch('/api/state', { cache: 'no-store' });
        if (res.ok) {
          const snapshot = await res.json();
          AppState.applySnapshot(snapshot);
        }
      } catch {
        // Ignore transient poll errors; SSE leader or fallback handles state
      }
    }
    AppState.lastRefreshed = DM.formatTime();
    UI.renderAll();
  }, 3000);

  // Initial Boot
  if (AppState.logs.length === 0) {
    AppState.addLog('Command Center ready (3s refresh).', 'info');
    AppState.addLog('ALERT: <strong>DM-103</strong> missing telemetry detected between Mangaluru & Hubballi.', 'missing');
    AppState.addLog('<strong>DM-102</strong> delayed en route to Kalaburagi (+45m supplier lag).', 'delay');
  }

  UI.renderFilterBar();
  UI.renderAll();

  Telemetry.connect({
    onUpdate: () => UI.renderAll(),
    onToast: (title, msg, type) => UI.showToast(title, msg, type),
    onTransportChange: () => UI.updateSimControls()
  });
})(window);
