/**
 * Turni Idrici Raffadali — Guardia Singola Istanza (Single-Instance Lock)
 *
 * Impedisce la doppia esecuzione contemporanea dell'app o della pagina web
 * sullo stesso dispositivo/browser (tra schede browser e finestra PWA installata).
 *
 * Meccanismo:
 * 1. Primario: Web Locks API (`navigator.locks`) — rilascio istantaneo anche in caso di crash.
 * 2. Coordinamento: `BroadcastChannel` + fallback `localStorage` (`storage` event)
 *    per gestire il trasferimento controllato della sessione ("Usa questa finestra")
 *    e la riattivazione automatica quando l'altra scheda viene chiusa.
 */

const LOCK_NAME = 'turni_idrici_raffadali_single_instance_lock';
const CHANNEL_NAME = 'turni_idrici_single_instance_v1';
const HEARTBEAT_INTERVAL_MS = 3000;
const HEARTBEAT_STALE_MS = 8500;
const RELOAD_GRACE_MS = 180;

function generateInstanceId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `inst_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Inizializza la guardia singola istanza.
 *
 * @param {Object} options
 * @param {string} options.storageKey Chiave localStorage per heartbeat/fallback
 * @param {(reason: 'already_open' | 'taken_over') => void} options.onBlocked
 * @param {() => void} options.onActivated
 * @returns {Promise<{ isActive: boolean, takeover: () => Promise<boolean>, release: () => void }>}
 */
export async function initSingleInstanceGuard({
  storageKey = 'tir_active_instance_v1',
  onBlocked = () => {},
  onActivated = () => {}
} = {}) {
  const instanceId = generateInstanceId();
  const takeoverKey = `${storageKey}_takeover`;
  const hasWebLocks =
    typeof navigator !== 'undefined' &&
    navigator.locks &&
    typeof navigator.locks.request === 'function';

  let isActive = false;
  let isInitialized = false;
  let isTakingOver = false;
  let wasTakenOver = false;
  let releaseWebLock = null;
  let heartbeatTimer = null;
  let isTearingDown = false;
  let channel = null;

  if (typeof BroadcastChannel !== 'undefined') {
    try {
      channel = new BroadcastChannel(CHANNEL_NAME);
    } catch {
      channel = null;
    }
  }

  function postSignal(message) {
    if (channel) {
      try {
        channel.postMessage(message);
      } catch {
        // Ignora errori canale chiuso
      }
    }
  }

  function writeHeartbeat() {
    try {
      localStorage.setItem(
        storageKey,
        JSON.stringify({ id: instanceId, ts: Date.now() })
      );
    } catch {
      // Ignora errori localStorage
    }
  }

  function clearOwnedHeartbeat() {
    try {
      const raw = localStorage.getItem(storageKey);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (parsed && parsed.id === instanceId) {
        localStorage.removeItem(storageKey);
      }
    } catch {
      // Ignora
    }
  }

  function hasFreshForeignHeartbeat() {
    try {
      const raw = localStorage.getItem(storageKey);
      if (!raw) return false;
      const parsed = JSON.parse(raw);
      if (!parsed || parsed.id === instanceId) return false;
      return Date.now() - Number(parsed.ts || 0) < HEARTBEAT_STALE_MS;
    } catch {
      return false;
    }
  }

  function startHeartbeat() {
    stopHeartbeat();
    writeHeartbeat();
    heartbeatTimer = setInterval(() => {
      if (isActive) {
        writeHeartbeat();
      }
    }, HEARTBEAT_INTERVAL_MS);
  }

  function stopHeartbeat() {
    if (heartbeatTimer) {
      clearInterval(heartbeatTimer);
      heartbeatTimer = null;
    }
  }

  function releaseOwnership({ notify = true } = {}) {
    const wasActive = isActive;
    isActive = false;
    stopHeartbeat();
    clearOwnedHeartbeat();

    if (releaseWebLock) {
      const fn = releaseWebLock;
      releaseWebLock = null;
      fn();
    }

    if (wasActive && notify) {
      postSignal({ type: 'RELEASED', from: instanceId, ts: Date.now() });
    }
  }

  function tryAcquireWebLock({ wait = false } = {}) {
    return new Promise((resolve) => {
      const options = wait ? { mode: 'exclusive' } : { mode: 'exclusive', ifAvailable: true };

      navigator.locks
        .request(LOCK_NAME, options, (lock) => {
          if (!lock) {
            resolve(false);
            return;
          }

          return new Promise((releaseLock) => {
            releaseWebLock = releaseLock;
            isActive = true;
            startHeartbeat();
            resolve(true);
          });
        })
        .catch(() => {
          resolve(false);
        });
    });
  }

  function pingOtherInstanceFallback() {
    return new Promise((resolve) => {
      if (!channel) {
        resolve(hasFreshForeignHeartbeat());
        return;
      }

      let answered = false;
      const handlePong = (event) => {
        const msg = event.data;
        if (msg && msg.type === 'PONG_ACTIVE' && msg.from !== instanceId) {
          answered = true;
          cleanup();
          resolve(true);
        }
      };

      const cleanup = () => {
        channel.removeEventListener('message', handlePong);
      };

      channel.addEventListener('message', handlePong);
      postSignal({ type: 'PING_ACTIVE', from: instanceId, ts: Date.now() });

      setTimeout(() => {
        if (!answered) {
          cleanup();
          resolve(hasFreshForeignHeartbeat());
        }
      }, 220);
    });
  }

  async function tryActivateInitial() {
    if (hasWebLocks) {
      let acquired = await tryAcquireWebLock({ wait: false });
      if (!acquired) {
        // Breve attesa per evitare falsi positivi durante un normale ricaricamento (F5)
        await sleep(RELOAD_GRACE_MS);
        if (isActive) {
          return true;
        }
        acquired = await tryAcquireWebLock({ wait: false });
      }
      return acquired;
    }

    // Fallback senza Web Locks API
    const otherExists = await pingOtherInstanceFallback();
    if (otherExists) {
      return false;
    }
    isActive = true;
    startHeartbeat();
    return true;
  }

  async function handleIncomingTakeover(fromId) {
    if (!fromId || fromId === instanceId || !isActive) {
      return;
    }
    wasTakenOver = true;
    releaseOwnership({ notify: true });
    onBlocked('taken_over');
  }

  async function handleIncomingRelease(fromId) {
    if (!isInitialized || isTakingOver || !fromId || fromId === instanceId || isActive || wasTakenOver || isTearingDown) {
      return;
    }
    await sleep(80);
    if (isActive || isTakingOver || wasTakenOver || isTearingDown) {
      return;
    }
    const acquired = hasWebLocks
      ? await tryAcquireWebLock({ wait: false })
      : !(await pingOtherInstanceFallback());
    if (acquired) {
      if (!hasWebLocks) {
        isActive = true;
        startHeartbeat();
      }
      onActivated();
    }
  }

  if (channel) {
    channel.addEventListener('message', (event) => {
      const msg = event.data;
      if (!msg || msg.from === instanceId) return;

      if (msg.type === 'PING_ACTIVE' && isActive) {
        postSignal({ type: 'PONG_ACTIVE', from: instanceId, ts: Date.now() });
      } else if (msg.type === 'TAKEOVER') {
        handleIncomingTakeover(msg.from);
      } else if (msg.type === 'RELEASED') {
        handleIncomingRelease(msg.from);
      }
    });
  }

  if (typeof window !== 'undefined') {
    window.addEventListener('storage', (event) => {
      if (event.key === takeoverKey && event.newValue) {
        try {
          const payload = JSON.parse(event.newValue);
          if (payload && payload.from && payload.from !== instanceId) {
            handleIncomingTakeover(payload.from);
          }
        } catch {
          // Ignora
        }
      } else if (event.key === storageKey && event.newValue === null && !isActive) {
        handleIncomingRelease('storage_cleared');
      }
    });

    const handleTeardown = () => {
      isTearingDown = true;
      releaseOwnership({ notify: true });
      if (channel) {
        try {
          channel.close();
        } catch {
          // Ignora
        }
      }
    };

    window.addEventListener('pagehide', handleTeardown);
    window.addEventListener('beforeunload', handleTeardown);
  }

  /**
   * Trasferisce la sessione attiva in questa scheda/finestra, bloccando quella precedente.
   */
  async function takeover() {
    if (isActive) {
      return true;
    }
    wasTakenOver = false;
    isTakingOver = true;

    const payload = { type: 'TAKEOVER', from: instanceId, ts: Date.now() };
    postSignal(payload);
    try {
      localStorage.setItem(takeoverKey, JSON.stringify(payload));
    } catch {
      // Ignora
    }

    try {
      if (hasWebLocks) {
        // Attende che la scheda precedente rilasci il lock (con timeout di sicurezza)
        const acquired = await Promise.race([
          tryAcquireWebLock({ wait: true }),
          sleep(1800).then(() => false)
        ]);
        if (acquired) {
          onActivated();
          return true;
        }
        return false;
      }

      await sleep(160);
      isActive = true;
      startHeartbeat();
      onActivated();
      return true;
    } finally {
      isTakingOver = false;
    }
  }

  const activated = await tryActivateInitial();
  isInitialized = true;
  if (!activated) {
    onBlocked('already_open');
  }

  return {
    get isActive() {
      return isActive;
    },
    takeover,
    release: () => {
      isTearingDown = true;
      releaseOwnership({ notify: true });
      if (channel) {
        try {
          channel.close();
        } catch {
          // Ignora
        }
      }
    }
  };
}
