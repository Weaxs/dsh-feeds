declare const __FEEDS_ROAM__: boolean;
export const isRoam = typeof __FEEDS_ROAM__ !== "undefined" && __FEEDS_ROAM__;
export const packageName = isRoam ? "pi-roam-feeds" : "dsh-feeds";
export const askLabel = (en: boolean) =>
  (en ? "Ask " : "问 ") + (isRoam ? "Pi" : "DeepSeek");
export const modelSetup = isRoam
  ? "请先在 Pi CLI 设置默认模型"
  : "请先在 DSH 设置默认模型";
