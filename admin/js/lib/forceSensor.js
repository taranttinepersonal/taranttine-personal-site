// Conexão com o sensor de força por Bluetooth (Web Bluetooth). Fala com o Tindeq Progressor pela interface que o
// fabricante publica: github.com/blims/Tindeq-Progressor-API. O sensor simulado passa pelos mesmos pacotes.
const SERVICE = '7e4e1701-1ea6-40c9-9dcc-13d34ffead57';
const DATA = '7e4e1702-1ea6-40c9-9dcc-13d34ffead57';
const CONTROL = '7e4e1703-1ea6-40c9-9dcc-13d34ffead57';
const CMD = { TARE: 100, START: 101, STOP: 102, BATTERY: 111 };
const RES = { REPLY: 0, WEIGHT: 1, LOW_BATTERY: 4 };

export const BLUEFY_URL = 'https://apps.apple.com/br/app/bluefy-web-ble-browser/id1492822055';

export function environment(nav = navigator) {
  const ua = nav.userAgent || '';
  const ios = /iPad|iPhone|iPod/.test(ua) || (/Macintosh/.test(ua) && nav.maxTouchPoints > 1);
  return { supported: !!nav.bluetooth?.requestDevice, ios };
}

// pacote do sensor: [tipo][tamanho] e, na leitura de força, repetições de [kg float32][tempo em µs uint32], little endian
export function parsePacket(view) {
  if (view.byteLength < 2) return { type: null };
  const type = view.getUint8(0), end = Math.min(view.byteLength, 2 + view.getUint8(1));
  if (type === RES.WEIGHT) {
    const samples = [];
    for (let i = 2; i + 8 <= end; i += 8) samples.push({ f: view.getFloat32(i, true), us: view.getUint32(i + 4, true) });
    return { type: 'force', samples };
  }
  if (type === RES.LOW_BATTERY) return { type: 'low' };
  if (type === RES.REPLY) return { type: 'reply', value: view.byteLength >= 6 ? view.getUint32(2, true) : null };
  return { type: null };
}
export function encodeForce(samples) {
  const v = new DataView(new ArrayBuffer(2 + samples.length * 8));
  v.setUint8(0, RES.WEIGHT); v.setUint8(1, samples.length * 8);
  samples.forEach((s, i) => { v.setFloat32(2 + i * 8, s.f, true); v.setUint32(6 + i * 8, s.us >>> 0, true); });
  return v;
}

// tudo que a tela usa: name, simulated, connected, battery, start/stop/tare/disconnect, onSample, onChange
class Sensor {
  constructor(name, simulated) { this.name = name; this.simulated = simulated; this.connected = true; this.battery = null; this.lowBattery = false; this.onSample = null; this.onChange = null; this._last = null; this._t = 0; }
  _packet(view) {
    const p = parsePacket(view);
    if (p.type === 'force') for (const s of p.samples) {
      if (!Number.isFinite(s.f)) continue;
      // o relógio do sensor é de 32 bits e volta a zero: soma só o intervalo
      if (this._last != null) { const d = ((s.us - this._last) >>> 0) / 1e6; this._t += d < 5 ? d : 0.0125; }
      this._last = s.us;
      this.onSample?.({ t: this._t, f: s.f });
    } else if (p.type === 'low') { this.lowBattery = true; this.onChange?.(); }
    else if (p.type === 'reply' && this._askedBattery && p.value) { this._askedBattery = false; this.battery = p.value / 1000; this.onChange?.(); }
  }
  _reset() { this._last = null; this._t = 0; }
}

class Progressor extends Sensor {
  constructor(device, control) {
    super(device.name || 'Progressor', false);
    this.device = device; this.control = control; this._queue = Promise.resolve();
  }
  // um comando por vez: o Bluetooth recusa escrita simultânea
  _send(cmd) {
    const run = () => { const b = new Uint8Array([cmd]); return this.control.writeValueWithResponse ? this.control.writeValueWithResponse(b) : this.control.writeValue(b); };
    const p = this._queue.then(run); this._queue = p.catch(() => {}); return p;
  }
  start() { this._reset(); return this._send(CMD.START); }
  stop() { return this._send(CMD.STOP); }
  tare() { return this._send(CMD.TARE); }
  readBattery() { this._askedBattery = true; return this._send(CMD.BATTERY); }
  disconnect() { this.connected = false; try { this.device.gatt.disconnect(); } catch { /* já caiu */ } }
}

let current = null;
export const getSensor = () => (current?.connected ? current : null);

export async function connectSensor() {
  const device = await navigator.bluetooth.requestDevice({ filters: [{ namePrefix: 'Progressor' }], optionalServices: [SERVICE] });
  const server = await device.gatt.connect();
  try {
    const service = await server.getPrimaryService(SERVICE);
    const data = await service.getCharacteristic(DATA), control = await service.getCharacteristic(CONTROL);
    const s = new Progressor(device, control);
    data.addEventListener('characteristicvaluechanged', (e) => s._packet(e.target.value));
    device.addEventListener('gattserverdisconnected', () => { s.connected = false; if (current === s) current = null; s.onChange?.(); });
    await data.startNotifications();
    current?.disconnect(); current = s;
    s.readBattery().catch(() => {});
    return s;
  } catch (e) { try { device.gatt.disconnect(); } catch { /* nada */ } throw e; }
}

export function connectError(e) {
  if (e?.name === 'NotFoundError') return 'Nenhum sensor escolhido. Aperte o botão do sensor para ligar e tente de novo.';
  if (e?.name === 'SecurityError' || e?.name === 'NotAllowedError') return 'O navegador bloqueou o Bluetooth. Libere o Bluetooth para o navegador nos ajustes do aparelho.';
  if (e?.name === 'NetworkError') return 'O sensor não respondeu. Feche o app do fabricante, desligue e ligue o sensor e tente de novo.';
  return `Não consegui conectar: ${e?.message || e}`;
}

// Sensor de mentira para treinar o uso da tela: 80 leituras por segundo, em pacotes iguais aos do aparelho.
class SimulatedSensor extends Sensor {
  constructor() { super('Sensor simulado', true); this.battery = 4.1; this._us = 4294000000; this._zero = 0.6; }
  async start() {
    this._reset(); clearInterval(this._timer); this._clock = performance.now();
    this._timer = setInterval(() => {
      const now = performance.now(), n = Math.min(40, Math.floor((now - this._clock) / 12.5)), out = [];
      for (let i = 0; i < n; i++) { this._clock += 12.5; this._us = (this._us + 12500) >>> 0; out.push({ f: this._force(this._clock) + this._zero + (Math.random() - 0.5) * 0.15, us: this._us }); }
      for (let i = 0; i < out.length; i += 15) this._packet(encodeForce(out.slice(i, i + 15)));
    }, 50);
  }
  _force(ms) {
    if (!this._effort) return 0;
    const t = (ms - this._effort.at) / 1000;
    if (t < 0 || t > 4.6) return 0;
    const rise = 1 - Math.exp(-t / 0.22), fall = t > 3.9 ? Math.max(0, 1 - (t - 3.9) / 0.5) : 1;
    return this._effort.kgf * rise * fall * (1 - 0.012 * t) + Math.sin(t * 21) * 0.4 * rise * fall;
  }
  effort(kgf) { this._effort = { at: performance.now() + 350, kgf }; }
  async stop() { clearInterval(this._timer); this._effort = null; }
  async tare() { this._zero = 0; }
  disconnect() { clearInterval(this._timer); this.connected = false; }
}
export function connectSimulated() { current?.disconnect(); current = new SimulatedSensor(); return current; }
export function disconnectSensor() { current?.disconnect(); current = null; }
