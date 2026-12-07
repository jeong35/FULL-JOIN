type Json = any;

export type EvaluationStateClient = {
  listWardrobe(): Promise<Json[]>;
  createWardrobe(item: Json): Promise<string>;
  deleteWardrobe(id: string): Promise<void>;
  isHearted(styleImageId: string): Promise<boolean>;
  heart(styleImageId: string): Promise<void>;
  unheart(styleImageId: string): Promise<void>;
};

const restorableWardrobeFields = [
  "slot", "kind", "color", "visual_fit", "material", "pattern", "seasons", "details",
] as const;

function restorableItem(item: Json): Json {
  return Object.fromEntries(restorableWardrobeFields.flatMap((key) => item[key] === undefined ? [] : [[key, item[key]]]));
}

async function clearWardrobe(client: EvaluationStateClient): Promise<void> {
  const current = await client.listWardrobe();
  for (const item of current) await client.deleteWardrobe(item.id);
}

export async function withIsolatedEvaluationState<T>(input: {
  client: EvaluationStateClient;
  styleImageId: string;
  wardrobe: Json[];
  run(wardrobeIds: string[]): Promise<T>;
}): Promise<{ value: T; wardrobeIds: string[]; restoredWardrobeIds: string[] }> {
  const baselineWardrobe = (await input.client.listWardrobe()).map(restorableItem);
  const baselineHearted = await input.client.isHearted(input.styleImageId);
  const caseWardrobeIds: string[] = [];
  let value!: T;
  let runError: unknown;
  try {
    await clearWardrobe(input.client);
    if (baselineHearted) await input.client.unheart(input.styleImageId);
    for (const item of input.wardrobe) caseWardrobeIds.push(await input.client.createWardrobe(restorableItem(item)));
    await input.client.heart(input.styleImageId);
    value = await input.run(caseWardrobeIds);
  } catch (error) {
    runError = error;
  }

  const restoredWardrobeIds: string[] = [];
  let restoreError: unknown;
  try {
    await clearWardrobe(input.client);
    if (await input.client.isHearted(input.styleImageId)) await input.client.unheart(input.styleImageId);
    for (const item of baselineWardrobe) restoredWardrobeIds.push(await input.client.createWardrobe(item));
    if (baselineHearted) await input.client.heart(input.styleImageId);
  } catch (error) {
    restoreError = error;
  }

  if (restoreError !== undefined) {
    const message = restoreError instanceof Error ? restoreError.message : String(restoreError);
    throw new Error(`evaluation state restoration failed: ${message}`, { cause: runError });
  }
  if (runError !== undefined) throw runError;
  return { value, wardrobeIds: caseWardrobeIds, restoredWardrobeIds };
}
