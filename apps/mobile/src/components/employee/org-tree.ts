import type { OrgNode } from '@/lib/types';

/** Tree building and card positions for the org chart. Pure, so the screen only draws what this returns. */

export type OrgTree = OrgNode & { children: OrgTree[]; /** Everyone below, not just direct reports. */ size: number };

/** Links people to their managers. Anyone whose manager isn't in the list (or who has none) becomes a root. */
export function buildTree(nodes: OrgNode[]): OrgTree[] {
  const byId = new Map<string, OrgTree>(nodes.map((node) => [node.id, { ...node, children: [], size: 0 }]));
  const roots: OrgTree[] = [];
  for (const node of byId.values()) {
    const manager = node.managerId ? byId.get(node.managerId) : undefined;
    if (manager) manager.children.push(node);
    else roots.push(node);
  }
  const measure = (tree: OrgTree): number => (tree.size = tree.children.reduce((sum, child) => sum + 1 + measure(child), 0));
  roots.forEach(measure);
  return roots;
}

/** Ids of everyone with reports, and the ones folded at first: below the top two levels, except the path to `meId`. */
export function foldable(roots: OrgTree[], meId: string | null): { parents: string[]; initiallyCollapsed: Set<string> } {
  const parents: string[] = [];
  const deep: string[] = [];
  const pathToMe = new Set<string>();
  const visit = (tree: OrgTree, depth: number, trail: string[]) => {
    if (tree.children.length) {
      parents.push(tree.id);
      if (depth >= 2) deep.push(tree.id);
    }
    if (tree.id === meId) trail.forEach((id) => pathToMe.add(id));
    tree.children.forEach((child) => visit(child, depth + 1, [...trail, tree.id]));
  };
  roots.forEach((root) => visit(root, 0, []));
  return { parents, initiallyCollapsed: new Set(deep.filter((id) => !pathToMe.has(id))) };
}

export const CARD = { width: 176, height: 146, gapX: 16, gapY: 48, padding: 28 };

export type PlacedNode = { node: OrgTree; x: number; y: number; open: boolean; root: boolean };
export type Line = { key: string; x: number; y: number; width: number; height: number };
export type Layout = { width: number; height: number; cards: PlacedNode[]; lines: Line[] };

/** Positions (unscaled) of every visible card, with each manager centred over their whole branch. */
export function layoutTree(roots: OrgTree[], collapsed: Set<string>): Layout {
  const cards: PlacedNode[] = [];
  const lines: Line[] = [];
  const isOpen = (tree: OrgTree) => tree.children.length > 0 && !collapsed.has(tree.id);

  const widths = new Map<string, number>();
  const measure = (tree: OrgTree): number => {
    const below = isOpen(tree) ? tree.children.reduce((sum, child) => sum + measure(child), CARD.gapX * (tree.children.length - 1)) : 0;
    const width = Math.max(CARD.width, below);
    widths.set(tree.id, width);
    return width;
  };

  let bottom = 0;
  /** Returns the card's centre x. */
  const place = (tree: OrgTree, left: number, top: number, root: boolean): number => {
    const width = widths.get(tree.id) ?? CARD.width;
    const centre = left + width / 2;
    const open = isOpen(tree);
    cards.push({ node: tree, x: centre - CARD.width / 2, y: top, open, root });
    bottom = Math.max(bottom, top + CARD.height);
    if (open) {
      const childTop = top + CARD.height + CARD.gapY;
      const barY = childTop - CARD.gapY / 2;
      let x = left;
      const centres = tree.children.map((child) => {
        const childCentre = place(child, x, childTop, false);
        x += (widths.get(child.id) ?? CARD.width) + CARD.gapX;
        return childCentre;
      });
      const from = Math.min(centre, centres[0]);
      const to = Math.max(centre, centres[centres.length - 1]);
      lines.push({ key: `${tree.id}:down`, x: centre, y: top + CARD.height, width: 0, height: CARD.gapY / 2 });
      if (to > from) lines.push({ key: `${tree.id}:bar`, x: from, y: barY, width: to - from, height: 0 });
      centres.forEach((c, i) =>
        lines.push({ key: `${tree.children[i].id}:up`, x: c, y: barY, width: 0, height: CARD.gapY / 2 }),
      );
    }
    return centre;
  };

  let x = CARD.padding;
  for (const root of roots) {
    const width = measure(root);
    place(root, x, CARD.padding, true);
    x += width + CARD.gapX;
  }
  return {
    width: Math.max(0, x - CARD.gapX + CARD.padding),
    // Room for the "expand" pill that hangs off the lowest cards.
    height: bottom + CARD.padding + 12,
    cards,
    lines,
  };
}
