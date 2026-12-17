// ============================================================
// Application Boot, Event Bindings & Real-Time Telemetry Wiring
// ============================================================
(function (global) {
  const DM = (global.DM = global.DM || {});
  const { AppState, UI, Map: NetworkMap, Telemetry } = DM;

  UI.onShipmentAction = (id, action) => {
    Telemetry.sendShipmentAction(id, action).catch((err) => {
      UI.showToast('Action Error', err.message, 'missing');
    });
  };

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

  // New Shipment Modal Bindings + Live Route Preview Map
  const modal = document.getElementById('newShipmentModal');
  const formError = document.getElementById('formError');
  const formOrigin = document.getElementById('formOrigin');
  const formDest = document.getElementById('formDest');
  const formExpectedDate = document.getElementById('formExpectedDate');

  if (formExpectedDate && !formExpectedDate.value) {
    formExpectedDate.value = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
  }

  const refreshDispatchPreview = () => {
    NetworkMap.renderDispatchPreview(formOrigin.value, formDest.value);
  };

  const closeModal = () => {
    modal.classList.add('hidden');
    formError.classList.add('hidden');
  };

  document.getElementById('openModalBtn').addEventListener('click', () => {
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

  document.getElementById('newShipmentForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const origin = formOrigin.value;
    const dest = formDest.value;
    const qty = parseInt(document.getElementById('formQty').value, 10) || 400;
    const paperType = document.getElementById('formPaperType').value;
    const carrier = document.getElementById('formCarrier').value;
    const expectedDelivery = formExpectedDate.value;

    if (origin === dest) {
      formError.textContent = 'Origin and destination branches must be different.';
      formError.classList.remove('hidden');
      return;
    }

    const availableStock = AppState.nodes[origin]?.stock ?? 0;
    if (qty > availableStock) {
      formError.textContent = `Insufficient stock at ${AppState.nodes[origin].name} (${availableStock.toLocaleString()} reams available).`;
      formError.classList.remove('hidden');
      return;
    }

    try {
      await Telemetry.dispatchShipment({
        origin,
        dest,
        qty,
        paperType,
        carrier,
        expectedDelivery
      });
      closeModal();
    } catch (err) {
      formError.textContent = err.message;
      formError.classList.remove('hidden');
    }
  });

  // Update Status Modal Bindings (from Shipment, New status, Current city workflow)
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

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeModal();
      closeUpdateModal();
      UI.closeTrackingDrawer();
      NetworkMap.closeInspector();
    }
  });

  // Initial Boot
  if (AppState.logs.length === 0) {
    AppState.addLog('Command Center initialized (Real-Time Telemetry Tracker).', 'info');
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
