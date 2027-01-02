// AudioParam write helper shared by effect modules.

export function setParamAt(param: AudioParam, value: number, at: number): void {
  try {
    param.cancelScheduledValues(at);
    param.setValueAtTime(value, at);
  } catch {
    param.value = value;
  }
}
