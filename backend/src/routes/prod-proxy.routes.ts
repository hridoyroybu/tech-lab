import { config } from '../config';
import { createSignedProxy } from './signed-proxy';

/**
 * /prod/* → DataFlowHub (Server 2). Signed with GATEWAY_HMAC_SECRET.
 * See routes/signed-proxy.ts for how the proxy streams and signs.
 */
export const prodProxyRouter = createSignedProxy({
  service: 'DataFlowHub',
  target: () => config.DATAFLOW_HUB_URL,
  secret: () => config.GATEWAY_HMAC_SECRET,
});

/**
 * /scale/* → scale-hub (through its HAProxy load balancer). Signed with its
 * own secret, SCALE_HMAC_SECRET. `x-chaos` is passed through for the
 * payments sandbox; scale-hub only honours it when CHAOS_ENABLED=true.
 */
export const scaleProxyRouter = createSignedProxy({
  service: 'scale-hub',
  target: () => config.SCALE_HUB_URL,
  secret: () => config.SCALE_HMAC_SECRET,
  forwardHeaders: ['x-chaos', 'x-min-lsn'],
});
