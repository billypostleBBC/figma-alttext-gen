const ALT_TEXT_CATEGORY_NAME = "alt-text";
const RUNTIME_ANNOTATION_FAILURE_REASON = "Annotation write failed at runtime";

type AnnotationWritableNode = SceneNode & {
  annotations: ReadonlyArray<{ label: string; categoryId?: string }>;
};

function canWriteAnnotations(node: SceneNode): node is AnnotationWritableNode {
  return "annotations" in node;
}

function getUnsupportedAnnotationReason(node: SceneNode): string {
  return `Unsupported node type for annotations: ${node.type}`;
}

async function resolveAltTextCategoryId(): Promise<string | null> {
  try {
    // @ts-expect-error annotations is proposed API
    const categories = await figma.annotations.getAnnotationCategoriesAsync();
    const existing = categories.find(
      (category: { label?: string; id?: string }) =>
        typeof category.label === "string" &&
        category.label.trim().toLowerCase() === ALT_TEXT_CATEGORY_NAME
    );
    if (existing?.id) {
      return existing.id;
    }
  } catch {
    return null;
  }

  try {
    // @ts-expect-error annotations is proposed API
    const created = await figma.annotations.addAnnotationCategoryAsync({
      label: ALT_TEXT_CATEGORY_NAME,
      color: "blue",
    });
    return created?.id ?? null;
  } catch {
    return null;
  }
}

export async function writeAltText(
  node: SceneNode,
  alt: string
): Promise<{
  annotationOk: boolean;
  fallbackLabel: boolean;
  annotationFailureReason: string | null;
}> {
  if (!alt.trim()) {
    return {
      annotationOk: true,
      fallbackLabel: false,
      annotationFailureReason: null,
    };
  }

  let annotationOk = false;
  let fallbackLabel = false;
  let annotationFailureReason: string | null = null;

  if (!canWriteAnnotations(node)) {
    annotationFailureReason = getUnsupportedAnnotationReason(node);
  } else {
    const categoryId = await resolveAltTextCategoryId();
    try {
      // @ts-expect-error annotations is proposed API
      node.annotations = categoryId ? [{ label: alt, categoryId }] : [{ label: alt }];
      annotationOk = true;
      annotationFailureReason = null;
    } catch {
      annotationOk = false;
      annotationFailureReason = RUNTIME_ANNOTATION_FAILURE_REASON;
    }
  }

  if (!annotationOk) {
    try {
      await figma.loadFontAsync({ family: "Inter", style: "Regular" });
      const textNode = figma.createText();
      textNode.characters = `ALT: ${alt}`;
      textNode.fontSize = 10;
      textNode.fills = [{ type: "SOLID", color: { r: 1, g: 1, b: 1 } }];
      textNode.x = node.x;
      textNode.y = node.y - 14;
      node.parent?.appendChild(textNode);
      fallbackLabel = true;
    } catch {
      fallbackLabel = false;
    }
  }

  return { annotationOk, fallbackLabel, annotationFailureReason };
}

export function writePluginData(node: SceneNode, alt: string, model: string) {
  const now = new Date().toISOString();
  node.setPluginData("altText", alt);
  node.setPluginData("altModel", model);
  node.setPluginData("altUpdatedAt", now);
  node.setPluginData("altStatus", "ok");
}
