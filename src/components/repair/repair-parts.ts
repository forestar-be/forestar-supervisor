import { REPAIR_PART_QUANTITY } from '@forestar-be/core/atelier';

import type { RepairPart, RepairPartDraft, ReplacedPart } from '@/lib/types';

export function repairPartKey(part: RepairPart): number | string {
  return 'id' in part ? part.id : part.key;
}

export function catalogRepairPartDraft(
  part: ReplacedPart,
  quantity: number = REPAIR_PART_QUANTITY.min,
): RepairPartDraft {
  return {
    key: crypto.randomUUID(),
    catalogPartName: part.name,
    name: part.name,
    unitPrice: part.price,
    quantity,
  };
}

export function repairPartChanges(lines: RepairPart[], initial: RepairPart[]) {
  const previous = new Map(initial.map((line) => [repairPartKey(line), line]));
  return lines.map((line) => {
    const { name, unitPrice, quantity, catalogPartName } = line;
    if ('id' in line) {
      const original = previous.get(line.id);
      const changed =
        original?.name !== name || original?.unitPrice !== unitPrice;
      return {
        id: line.id,
        quantity,
        ...(catalogPartName === null && changed ? { name, unitPrice } : {}),
      };
    }
    if (catalogPartName !== null) return { catalogPartName, quantity };
    return {
      name,
      unitPrice,
      quantity,
      ...(line.addToCatalog ? { addToCatalog: true } : {}),
    };
  });
}
