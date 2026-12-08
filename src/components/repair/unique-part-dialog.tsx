'use client';

import { useId, useState, type FormEvent } from 'react';
import {
  Button,
  Checkbox,
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Label,
  QuantityStepper,
} from '@forestar-be/ui';
import {
  findDuplicateRepairPartName,
  REPAIR_PART_QUANTITY,
  repairPartNameKey,
  validateRepairPartInput,
  type RepairPartLine,
} from '@forestar-be/core/atelier';

import type { ReplacedPart } from '@/lib/types';

interface UniquePartDialogProps {
  initial?: RepairPartLine;
  otherLines: readonly RepairPartLine[];
  catalog: readonly ReplacedPart[];
  busy: boolean;
  onClose: () => void;
  onSubmit: (part: RepairPartLine, addToCatalog: boolean) => Promise<boolean>;
  onPickCatalog: (part: ReplacedPart, quantity: number) => Promise<boolean>;
}

export function UniquePartDialog({
  initial,
  otherLines,
  catalog,
  busy,
  onClose,
  onSubmit,
  onPickCatalog,
}: UniquePartDialogProps) {
  const nameId = useId();
  const priceId = useId();
  const catalogId = useId();
  const [name, setName] = useState(initial?.name ?? '');
  const [price, setPrice] = useState(
    initial ? String(initial.unitPrice).replace('.', ',') : '',
  );
  const [quantity, setQuantity] = useState(
    initial?.quantity ?? REPAIR_PART_QUANTITY.min,
  );
  const [addToCatalog, setAddToCatalog] = useState(false);
  const [error, setError] = useState('');
  const matchingPart = catalog.find(
    (part) => repairPartNameKey(part.name) === repairPartNameKey(name),
  );

  function canAdd(part: { name: string }) {
    if (findDuplicateRepairPartName([...otherLines, part]) === null)
      return true;
    setError('Cette pièce figure déjà sur la fiche.');
    return false;
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;

    const rawPrice = price.trim().replace(',', '.');
    const unitPrice = /^-?(?:\d+(?:\.\d*)?|\.\d+)$/.test(rawPrice)
      ? Number(rawPrice)
      : NaN;
    const validated = validateRepairPartInput({ name, unitPrice, quantity });
    if (!validated.ok) {
      setError(validated.message);
      return;
    }
    if (!canAdd(validated.value)) return;
    setError('');
    if (
      await onSubmit(validated.value, !initial && !matchingPart && addToCatalog)
    )
      onClose();
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) onClose();
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {initial ? 'Modifier la pièce unique' : 'Ajouter une pièce unique'}
          </DialogTitle>
        </DialogHeader>
        <form
          className="space-y-4"
          noValidate
          onSubmit={(event) => void submit(event)}
        >
          <div className="space-y-1.5">
            <Label htmlFor={nameId}>Nom</Label>
            <Input
              id={nameId}
              value={name}
              required
              disabled={busy}
              onChange={(event) => {
                setName(event.target.value);
                setError('');
                if (
                  catalog.some(
                    (part) =>
                      repairPartNameKey(part.name) ===
                      repairPartNameKey(event.target.value),
                  )
                ) {
                  setAddToCatalog(false);
                }
              }}
            />
            {matchingPart && (
              <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                <span>Cette pièce existe dans la liste.</span>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={busy}
                  onClick={() => {
                    if (canAdd(matchingPart)) {
                      void onPickCatalog(matchingPart, quantity).then(
                        (saved) => {
                          if (saved) onClose();
                        },
                      );
                    }
                  }}
                >
                  Choisir la pièce du catalogue
                </Button>
              </div>
            )}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor={priceId}>Prix unitaire (€)</Label>
            <Input
              id={priceId}
              value={price}
              inputMode="decimal"
              required
              disabled={busy}
              onChange={(event) => {
                setPrice(event.target.value);
                setError('');
              }}
            />
          </div>
          <div className="space-y-1.5">
            <span className="text-sm font-medium">Quantité</span>
            <QuantityStepper
              label="Quantité"
              value={quantity}
              min={REPAIR_PART_QUANTITY.min}
              max={REPAIR_PART_QUANTITY.max}
              onChange={setQuantity}
              disabled={busy}
            />
          </div>
          {!initial && (
            <div className="flex items-center gap-2">
              <Checkbox
                id={catalogId}
                checked={addToCatalog && !matchingPart}
                disabled={busy || Boolean(matchingPart)}
                onCheckedChange={(checked) => setAddToCatalog(checked === true)}
              />
              <Label htmlFor={catalogId}>Ajouter au catalogue</Label>
            </div>
          )}
          {error && (
            <p className="text-sm text-destructive" role="alert">
              {error}
            </p>
          )}
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={onClose}
            >
              Annuler
            </Button>
            <Button type="submit" disabled={busy}>
              {initial ? 'Enregistrer' : 'Ajouter'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
