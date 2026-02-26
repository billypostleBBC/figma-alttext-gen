const KEY_API = "geminiApiKey";
const KEY_VALID = "geminiApiKeyValid";
const KEY_MODEL = "geminiModel";
const KEY_COOLDOWN = "geminiCooldownUntil";

export async function getApiKey(): Promise<string | null> {
  return await figma.clientStorage.getAsync(KEY_API);
}

export async function setApiKey(apiKey: string): Promise<void> {
  await figma.clientStorage.setAsync(KEY_API, apiKey);
}

export async function clearApiKey(): Promise<void> {
  await figma.clientStorage.deleteAsync(KEY_API);
  await figma.clientStorage.deleteAsync(KEY_VALID);
}

export async function getApiKeyValid(): Promise<boolean> {
  const val = await figma.clientStorage.getAsync(KEY_VALID);
  return Boolean(val);
}

export async function setApiKeyValid(valid: boolean): Promise<void> {
  await figma.clientStorage.setAsync(KEY_VALID, valid);
}

export async function getModel(): Promise<string | null> {
  return await figma.clientStorage.getAsync(KEY_MODEL);
}

export async function setModel(model: string): Promise<void> {
  await figma.clientStorage.setAsync(KEY_MODEL, model);
}

export async function getCooldownUntilDate(): Promise<string | null> {
  return await figma.clientStorage.getAsync(KEY_COOLDOWN);
}

export async function setCooldownUntilDate(dateKey: string): Promise<void> {
  await figma.clientStorage.setAsync(KEY_COOLDOWN, dateKey);
}

export async function clearCooldownUntilDate(): Promise<void> {
  await figma.clientStorage.deleteAsync(KEY_COOLDOWN);
}
