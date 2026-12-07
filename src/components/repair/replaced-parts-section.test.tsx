import '@testing-library/jest-dom/vitest';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';

import { ReplacedPartsSection } from './replaced-parts-section';

const blade = { name: 'Lame', price: 12.5 };
const spacer = {
  id: 8,
  name: 'Entretoise',
  unitPrice: 3.75,
  quantity: 2,
  catalogPartName: null,
};
const catalogLine = {
  id: 9,
  name: blade.name,
  unitPrice: 10,
  quantity: 1,
  catalogPartName: blade.name,
};

function renderSection({
  readOnly = false,
  editable = true,
  withCatalogLine = false,
} = {}) {
  const events = {
    onSaveUnique: vi.fn().mockResolvedValue(true),
    onPickCatalog: vi.fn().mockResolvedValue(true),
    onDelete: vi.fn(),
    onQuantityChange: vi.fn(),
    onSelectionChange: vi.fn(),
  };
  render(
    <ReplacedPartsSection
      values={withCatalogLine ? [spacer, catalogLine] : [spacer]}
      possibleValues={[blade]}
      editable={editable}
      readOnly={readOnly}
      {...events}
    />,
  );
  return events;
}

function name(value: string) {
  fireEvent.change(screen.getByLabelText('Nom'), { target: { value } });
}

function price(value: string) {
  fireEvent.change(screen.getByLabelText('Prix unitaire (€)'), {
    target: { value },
  });
}

afterEach(cleanup);

it('ajoute une pièce gratuite avec la case catalogue décochée, puis ferme le dialogue', async () => {
  const events = renderSection();
  fireEvent.click(screen.getByRole('button', { name: 'Pièce unique' }));
  expect(
    screen.getByRole('checkbox', { name: 'Ajouter au catalogue' }),
  ).not.toBeChecked();
  name('   Vis   spéciale  ');
  fireEvent.click(screen.getByRole('button', { name: 'Ajouter' }));
  expect(screen.getByRole('alert')).toHaveTextContent('prix unitaire');
  price('0');
  fireEvent.click(screen.getByRole('button', { name: 'Ajouter' }));
  await waitFor(() =>
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
  );
  expect(events.onSaveUnique).toHaveBeenCalledWith(
    { name: 'Vis spéciale', unitPrice: 0, quantity: 1 },
    false,
    undefined,
  );
});

it('corrige une pièce unique préremplie et affiche le prix figé des pièces liées', async () => {
  const events = renderSection({ editable: false, withCatalogLine: true });
  expect(screen.getByText('Unique')).toBeInTheDocument();
  expect(screen.getByText('Lame — 10€')).toBeInTheDocument();
  expect(
    screen.queryByRole('button', { name: 'Modifier Lame' }),
  ).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Modifier Entretoise' }));
  expect(screen.getByLabelText('Nom')).toHaveValue('Entretoise');
  expect(screen.getByLabelText('Prix unitaire (€)')).toHaveValue('3,75');
  expect(screen.getByRole('spinbutton', { name: 'Quantité' })).toHaveValue(2);
  name('Entretoise longue');
  price('5,25');
  fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
  await waitFor(() =>
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
  );
  expect(events.onSaveUnique).toHaveBeenCalledWith(
    { name: 'Entretoise longue', unitPrice: 5.25, quantity: 2 },
    false,
    spacer,
  );
});

it('refuse un nom déjà présent sur la fiche', () => {
  const events = renderSection();
  fireEvent.click(screen.getByRole('button', { name: 'Pièce unique' }));
  name('  ENTRETOISE ');
  price('1,5');
  fireEvent.click(screen.getByRole('button', { name: 'Ajouter' }));
  expect(screen.getByRole('alert')).toHaveTextContent(
    'figure déjà sur la fiche',
  );
  expect(events.onSaveUnique).not.toHaveBeenCalled();
});

it('propose la pièce du catalogue et désactive la publication d’un doublon', async () => {
  const events = renderSection();
  fireEvent.click(screen.getByRole('button', { name: 'Pièce unique' }));
  name(' laME ');
  expect(
    screen.getByText('Cette pièce existe dans la liste.'),
  ).toBeInTheDocument();
  expect(
    screen.getByRole('checkbox', { name: 'Ajouter au catalogue' }),
  ).toHaveAttribute('aria-disabled', 'true');
  fireEvent.click(
    screen.getByRole('button', { name: 'Choisir la pièce du catalogue' }),
  );
  await waitFor(() =>
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
  );
  expect(events.onPickCatalog).toHaveBeenCalledWith(blade, 1, undefined);
});

it('permet de publier une nouvelle pièce au catalogue', async () => {
  const events = renderSection();
  fireEvent.click(screen.getByRole('button', { name: 'Pièce unique' }));
  name('Roue spéciale');
  price('20');
  fireEvent.click(
    screen.getByRole('checkbox', { name: 'Ajouter au catalogue' }),
  );
  fireEvent.click(screen.getByRole('button', { name: 'Ajouter' }));
  await waitFor(() =>
    expect(events.onSaveUnique).toHaveBeenCalledWith(
      { name: 'Roue spéciale', unitPrice: 20, quantity: 1 },
      true,
      undefined,
    ),
  );
});

it('désactive les écritures sur une fiche archivée', () => {
  renderSection({ readOnly: true });
  expect(screen.getByRole('button', { name: 'Pièce unique' })).toBeDisabled();
  expect(
    screen.getByRole('button', { name: 'Modifier Entretoise' }),
  ).toBeDisabled();
  expect(
    screen.getByRole('button', { name: 'Supprimer Entretoise' }),
  ).toBeDisabled();
  expect(
    screen.getByRole('spinbutton', { name: 'Quantité de Entretoise' }),
  ).toBeDisabled();
});
