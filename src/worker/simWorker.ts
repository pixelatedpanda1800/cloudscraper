/// <reference lib="webworker" />
import { loadLocal, saveLocal } from '../persist';
import type { FromSim, ToSim } from './protocol';
import { SimHost } from './simHost';

/** The worker's shell: real clock in, messages out. */
const scope = self as unknown as DedicatedWorkerGlobalScope;

function post(msg: FromSim): void {
  // Hand the snapshot's memory over instead of copying it.
  const transfer = msg.type === 'snapshot' ? [msg.snapshot.agents.buffer, msg.snapshot.cars.buffer, msg.snapshot.rooms.buffer] : [];
  scope.postMessage(msg, transfer);
}

const host = new SimHost(post, { save: saveLocal, load: loadLocal });
scope.onmessage = (e: MessageEvent<ToSim>) => host.handle(e.data);

let last = performance.now();
setInterval(() => {
  const now = performance.now();
  host.advance(now - last);
  last = now;
}, 10);
