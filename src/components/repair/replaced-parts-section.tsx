'use client';

import { useState } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { Button, MultiCombobox, QuantityStepper } from '@forestar-be/ui';
import {
  catalogPartToString,
  REPAIR_PART_QUANTITY,
  type RepairPartLine,
} from '@forestar-be/core/atelier';

import type { RepairPart, ReplacedPart } from '@/lib/types';
import { repairPartKey } from './repair-parts';
import { UniquePartDialog } from './unique-part-dialog';

interface ReplacedPartsSectionProps {
  values: RepairPart[];
  possibleValues: ReplacedPart[];
  editable: boolean;
  onSelectionChange: (names: string[]) => void;
  onQuantityChange: (part: RepairPart, quantity: number) => void;
  onDelete: (part: RepairPart) => void;
  onSaveUnique: (
    part: RepairPartLine,
    addToCatalog: boolean,
    existing?: RepairPart,
  ) => Promise<boolean>;
  onPickCatalog: (
    part: ReplacedPart,
    quantity: number,
    existing?: RepairPart,
  ) => Promise<boolean>;
  readOnly?: boolean;
  saving?: boolean;
}

export function ReplacedPartsSection({
  values,
  possibleValues,
  editable,
  onSelectionChange,
  onQuantityChange,
  onDelete,
  onSaveUnique,
  onPickCatalog,
  readOnly = false,
  saving = false,
}: ReplacedPartsSectionProps) {
  const [dialog, setDialog] = useState<{ existing?: RepairPart } | null>(null);
  const options = possibleValues.map((part) => ({
    value: part.name,
    label: catalogPartToString(part),
  }));
  const disabled = readOnly || saving;
  const editedKey = dialog?.existing && repairPartKey(dialog.existing);

  return (
    <div className="my-4 flex flex-col gap-2">
      <span className="text-sm font-medium text-muted-foreground">
        Pièces remplacées :
      </span>
      {editable && (
        <div className="flex flex-wrap items-start gap-2">
          <MultiCombobox
            options={options}
            value={values.flatMap(({ catalogPartName }) =>
              catalogPartName === null ? [] : [catalogPartName],
            )}
            onChange={onSelectionChange}
            placeholder="Sélectionner des pièces"
            searchPlaceholder="Rechercher une pièce…"
            emptyMessage="Aucune pièce trouvée"
            className="w-full max-w-md"
            disabled={disabled}
          />
          <Button
            type="button"
            variant="outline"
            disabled={disabled}
            onClick={() => setDialog({})}
          >
            <Plus className="size-4" aria-hidden="true" />
            Pièce unique
          </Button>
        </div>
      )}
      {values.length === 0 ? (
        <span className="text-sm text-muted-foreground">Aucune</span>
      ) : (
        <ul className="divide-y divide-border rounded-md border border-border">
          {values.map((part) => (
            <li
              key={repairPartKey(part)}
              className="flex flex-wrap items-center justify-between gap-2 px-3 py-2"
            >
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label={`Supprimer ${part.name}`}
                  disabled={disabled}
                  onClick={() => onDelete(part)}
                >
                  <Trash2
                    className="size-4 text-destructive"
                    aria-hidden="true"
                  />
                </Button>
                <span className="text-sm">
                  {part.name} — {part.unitPrice}€
                </span>
                {part.catalogPartName === null && (
                  <>
                    <span className="rounded border border-border px-1.5 text-xs text-muted-foreground">
                      Unique
                    </span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`Modifier ${part.name}`}
                      disabled={disabled}
                      onClick={() => setDialog({ existing: part })}
                    >
                      <Pencil className="size-4" aria-hidden="true" />
                    </Button>
                  </>
                )}
              </div>
              <QuantityStepper
                value={part.quantity}
                min={REPAIR_PART_QUANTITY.min}
                max={REPAIR_PART_QUANTITY.max}
                disabled={disabled}
                label={`Quantité de ${part.name}`}
                onChange={(quantity) => onQuantityChange(part, quantity)}
              />
            </li>
          ))}
        </ul>
      )}
      {dialog && !readOnly && (
        <UniquePartDialog
          initial={dialog.existing}
          otherLines={values.filter(
            (part) => repairPartKey(part) !== editedKey,
          )}
          catalog={possibleValues}
          busy={saving}
          onClose={() => setDialog(null)}
          onSubmit={(part, addToCatalog) =>
            onSaveUnique(part, addToCatalog, dialog.existing)
          }
          onPickCatalog={(part, quantity) =>
            onPickCatalog(part, quantity, dialog.existing)
          }
        />
      )}
    </div>
  );
}
