// A single explicitly configured backend; never silently fail over writes.
import config from './runtime-config.json' with {type:'json'};
if(!Number.isInteger(config.backendPort)||config.backendPort<1024||config.backendPort>65535)throw Error('工作台服务端口配置无效');
export const backendBase=()=>`${location.protocol}//${location.hostname}:${config.backendPort}`;
