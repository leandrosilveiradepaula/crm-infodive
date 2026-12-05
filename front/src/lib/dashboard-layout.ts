/** Reorder only visible widgets; hidden configuration entries keep their slots. */
export function reorderVisibleDashboardWidgets<T extends { id: string; isVisible: boolean }>(
    widgets: T[], sourceIndex: number, destinationIndex: number, draggableId: string,
): T[] {
    const visible = widgets.filter(widget => widget.isVisible);
    if (!Number.isInteger(sourceIndex) || !Number.isInteger(destinationIndex) ||
        sourceIndex < 0 || destinationIndex < 0 || sourceIndex >= visible.length ||
        destinationIndex >= visible.length || visible[sourceIndex].id !== draggableId ||
        sourceIndex === destinationIndex) return widgets;
    const [moved] = visible.splice(sourceIndex, 1);
    visible.splice(destinationIndex, 0, moved);
    let next = 0;
    return widgets.map(widget => widget.isVisible ? visible[next++] : widget);
}
