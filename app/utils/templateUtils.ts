/**
 * Shared utility for template-related helpers.
 * Avoids code duplication across TemplateCard, TemplateDetailModal, and template detail page.
 */

/**
 * Generate a consistent gradient string based on a template name.
 * Used for placeholder backgrounds when no preview_image is available.
 */
export function getTemplateGradient(name: string): string {
    const colors = [
        ['#4f46e5', '#ec4899'], // Indigo to Pink
        ['#06b6d4', '#3b82f6'], // Cyan to Blue
        ['#8b5cf6', '#d946ef'], // Violet to Fuchsia
        ['#10b981', '#3b82f6'], // Emerald to Blue
        ['#f59e0b', '#ef4444'], // Amber to Red
    ];
    const index = name.length % colors.length;
    return `linear-gradient(135deg, ${colors[index][0]}, ${colors[index][1]})`;
}
