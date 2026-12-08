'use client';

import { useEffect, useMemo, useState, useRef } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useStopwatch } from 'react-timer-hook';
import {
  CheckCircle2,
  FileText,
  Pencil,
  Repeat,
  Save,
  SearchX,
} from 'lucide-react';
import {
  Alert,
  AlertDescription,
  Button,
  Checkbox,
  EmptyState,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  cn,
  Spinner,
  StatusBadge,
  toast,
} from '@forestar-be/ui';
import dayjs from '@/lib/dayjs';
import { useAuth } from '@/lib/auth';
import {
  addImage,
  archiveRepair,
  createRepairCalendarEvent,
  deleteImage,
  deleteRepair,
  fetchRepairById,
  getRepairPdf,
  getRepairTicketHtml,
  printRepairTicketsAtCounter,
  handOverRepair,
  isHttpError,
  sendRepairEmail,
  sendRepairToDropbox,
  unarchiveRepair,
  updateRepair,
  previewRepairStorageTransition,
} from '@/lib/api';
import { notifyError, notifySuccess, notifyWarning } from '@/lib/notifications';
import { getInvoiceStatusLabel, getInvoiceStatusTone } from '@/lib/invoice';
import { printHtml, printPdfBlob } from '@/lib/print-html';
import {
  COUNTER_PRINT_SUCCESS_MESSAGE,
  describeCounterPrintError,
} from '@/lib/counter-print';
import { fetchConfigAsync } from '@/store/configSlice';
import { useAppDispatch, useAppSelector } from '@/store/hooks';
import {
  clientDraftFrom,
  diffClientDraft,
  type ClientConflict,
  type ClientDraft,
} from '@forestar-be/core/clients';
import type {
  MachineRepair,
  MachineRepairFromApi,
  MachineRepairHandoverResult,
  ServiceInvoiceStatus,
  RepairPart,
  ReplacedPart,
} from '@/lib/types';
import {
  findDuplicateRepairPartName,
  getSuffixPrice,
  getTotalPrice,
  getTotalPriceParts,
  getWorkingTimePrice,
  type RepairPartLine,
} from '@forestar-be/core/atelier';
import {
  computeManualWorkingTime,
  diffRepairFields,
  type ManualTimeField,
} from '@/lib/single-repair';
import { CounterPrintFailedDialog } from './counter-print-failed-dialog';
import { RepairHeader } from './repair-header';
import { StorageTransitionDialogs } from '@/components/storage/storage-transition-dialogs';
import { RepairStoragePanel } from '@/components/storage/repair-storage-panel';
import { RepairField } from './repair-field';
import { RepairSelect } from './repair-select';
import { RepairDatesSection } from './repair-dates-section';
import { RelatedRepairsButton } from './related-repairs-dialog';
import { HandoverDialog } from './handover-dialog';
import { WorkingTimeEditor } from './working-time-editor';
import { ReplacedPartsSection } from './replaced-parts-section';
import {
  catalogRepairPartDraft,
  repairPartChanges,
  repairPartKey,
} from './repair-parts';
import { PhotosSection } from './photos-section';
import { CallHistoryDialog } from './call-history-dialog';
import {
  CalendarEventDialog,
  type CalendarEventData,
} from './calendar-event-dialog';
import { ChangeClientDialog } from './change-client-dialog';

import type {
  StorageTransitionPreview,
  StorageTransitionConfirmation,
} from '@/lib/storage';

type EditableSection = 'repairDetails' | 'technicalInfo';

/**
 * Message serveur d'un 409 `repair_archived` (fiche archivée entre-temps
 * dans un autre onglet), ou `null` pour toute autre erreur — laquelle garde
 * son message générique habituel.
 */
function archivedConflictMessage(error: unknown): string | null {
  if (!isHttpError(error)) return null;
  const data = error.data as { code?: string } | undefined;
  return data?.code === 'repair_archived' ? error.message : null;
}

/** Date les champs `Date` que le serveur renvoie en texte. */
function mapRepairFromApi(data: MachineRepairFromApi): MachineRepair {
  return {
    ...data,
    start_timer: data.start_timer ? new Date(data.start_timer) : null,
    client_call_times: data.client_call_times.map((time) => new Date(time)),
  };
}

/**
 * Fiche réparation, portée de `src/pages/SingleRepair.tsx` (CRA + MUI) vers
 * Next 16 + `@forestar-be/ui`. Chaque section (« Détails », « Informations
 * techniques », « Coordonnées du client ») garde un unique bouton
 * édition/sauvegarde, comme l'ancien code : tous les champs d'une section
 * partagent son état éditable.
 */
export function RepairPageClient() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const auth = useAuth();
  const dispatch = useAppDispatch();

  const [repair, setRepair] = useState<MachineRepair | null>(null);
  const [initialRepair, setInitialRepair] = useState<MachineRepair | null>(
    null,
  );
  const [loading, setLoading] = useState(true);
  const savingRepair = useRef(false);
  const [pendingTransition, setPendingTransition] = useState<{
    data: Record<string, unknown>;
    preview: StorageTransitionPreview;
    confirmation: StorageTransitionConfirmation;
  } | null>(null);
  const [physicalReminder, setPhysicalReminder] = useState<string | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [isLoadingSendEmail, setIsLoadingSendEmail] = useState(false);
  const [isLoadingDropbox, setIsLoadingDropbox] = useState(false);
  const [isLoadingDownload, setIsLoadingDownload] = useState(false);
  const [isLoadingPrint, setIsLoadingPrint] = useState(false);
  const [isPrintingTickets, setIsPrintingTickets] = useState(false);
  const [counterPrintError, setCounterPrintError] = useState<string | null>(
    null,
  );
  const [isLoadingSaveCall, setIsLoadingSaveCall] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [isArchiving, setIsArchiving] = useState(false);
  // R003-S05 — « Machine rendue au client » : boîte de dialogue avec la date
  // de sortie, séparée de `isArchiving` (« Archiver sans sortie ») pour ne
  // pas désactiver le bouton d'un archivage en cours d'une autre fiche.
  const [isHandoverOpen, setIsHandoverOpen] = useState(false);
  const [isHandingOver, setIsHandingOver] = useState(false);
  const [editableSections, setEditableSections] = useState<
    Partial<Record<EditableSection, boolean>>
  >({});
  const [isCallTimesModalOpen, setIsCallTimesModalOpen] = useState(false);
  const [isCalendarEventModalOpen, setIsCalendarEventModalOpen] =
    useState(false);
  const [isLoadingCalendarEvent, setIsLoadingCalendarEvent] = useState(false);
  const [calendarEventError, setCalendarEventError] = useState<string | null>(
    null,
  );
  // R009-S02 — carte « Coordonnées du client » : édition à part du reste de la
  // fiche (AC-05), le serveur modifiant le client et non la fiche elle-même.
  const [clientEditable, setClientEditable] = useState(false);
  const [clientDraft, setClientDraft] = useState<ClientDraft | null>(null);
  const [clientConflict, setClientConflict] = useState<ClientConflict | null>(
    null,
  );
  const [isSavingClient, setIsSavingClient] = useState(false);
  const [isChangeClientOpen, setIsChangeClientOpen] = useState(false);
  const [isChangingClient, setIsChangingClient] = useState(false);

  const {
    brands,
    repairerNames,
    replacedParts,
    machineType,
    robotType,
    config,
  } = useAppSelector((state) => state.config);

  const hourlyRate = Number(config['Taux horaire'] || '0');
  const priceDevis = Number(config['Prix devis'] || '0');
  const priceHivernage = Number(config['Prix hivernage'] || '0');
  const colorByState = useMemo(() => {
    try {
      return JSON.parse(config['États'] || '{}') as Record<string, string>;
    } catch {
      return {} as Record<string, string>;
    }
  }, [config]);

  // Fiche archivée (R001, D-18) : lecture seule tant qu'elle n'est pas
  // désarchivée. Dérivé de `archived_at`, jamais d'un état local séparé.
  const readOnly = Boolean(repair?.archived_at);

  const {
    totalSeconds,
    seconds,
    minutes,
    hours,
    days,
    isRunning,
    pause,
    reset,
  } = useStopwatch({ autoStart: false });

  // Chargement de la fiche. `id` est garanti non vide par le segment
  // dynamique `[id]` : pas de branche « identifiant manquant » à porter ici.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const repairData = (await fetchRepairById(
          id,
          auth.token,
        )) as MachineRepairFromApi;
        if (cancelled) return;
        const repairDataWithDate = mapRepairFromApi(repairData);
        setInitialRepair(repairDataWithDate);
        setRepair(repairDataWithDate);
      } catch (error) {
        if (cancelled) return;
        console.error('Error fetching repair:', error);
        if (isHttpError(error) && error.status === 404) {
          setNotFound(true);
        } else {
          notifyError(
            `Une erreur s'est produite lors de la récupération des données ${error}`,
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [id, auth.token]);

  const closeAllEditableSections = () => {
    setEditableSections({});
    setClientEditable(false);
    setClientDraft(null);
    setClientConflict(null);
  };

  /**
   * Un 409 `repair_archived` veut dire que la fiche a été archivée ailleurs
   * (un autre onglet, par exemple) pendant qu'elle était affichée ici. Le
   * message du serveur est déjà notifié par l'appelant ; cette fonction
   * relit la fiche pour remplacer la valeur refusée par la valeur réelle et
   * repasser la page en lecture seule (`readOnly` se dérive d'`archived_at`),
   * plutôt que de laisser un champ modifiable qui ne s'enregistrera plus.
   */
  const reloadRepairAfterConflict = async () => {
    try {
      const repairData = (await fetchRepairById(
        id,
        auth.token,
      )) as MachineRepairFromApi;
      const repairDataWithDate = mapRepairFromApi(repairData);
      setInitialRepair(repairDataWithDate);
      setRepair(repairDataWithDate);
    } catch (error) {
      console.error('Error reloading repair after conflict:', error);
    } finally {
      closeAllEditableSections();
    }
  };

  // R009-S02 — carte « Coordonnées du client » (AC-05) : édition à part, un
  // client peut porter plusieurs fiches (D-19), `diffRepairFields` ne s'y
  // applique donc pas. `PATCH /machine-repairs/:id` avec `client: {…}` modifie
  // le client lui-même ; un 409 `client_conflict` s'affiche sous le champ en
  // cause, sans rien enregistrer.
  const startEditClient = () => {
    if (!repair || readOnly) return;
    setClientDraft(clientDraftFrom(repair.client));
    setClientConflict(null);
    setClientEditable(true);
  };

  const cancelEditClient = () => {
    setClientEditable(false);
    setClientDraft(null);
    setClientConflict(null);
  };

  const handleClientDraftChange = (
    event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>,
  ) => {
    const { name, value } = event.target;
    setClientDraft((prev) => (prev ? { ...prev, [name]: value } : prev));
    // Une nouvelle saisie du champ en conflit efface le message : on ne le
    // ré-affiche qu'au prochain refus du serveur.
    if (clientConflict && name === clientConflict.field) {
      setClientConflict(null);
    }
  };

  const handleSaveClient = async () => {
    if (!repair || !id || !clientDraft) return;
    const changed = diffClientDraft(
      clientDraft,
      clientDraftFrom(repair.client),
    );
    if (Object.keys(changed).length === 0) {
      cancelEditClient();
      return;
    }
    setIsSavingClient(true);
    setClientConflict(null);
    try {
      const updated = await updateRepair(auth.token, id, { client: changed });
      setRepair((prev) => (prev ? { ...prev, client: updated.client } : prev));
      setInitialRepair((prev) =>
        prev ? { ...prev, client: updated.client } : prev,
      );
      notifySuccess('Client mis à jour avec succès');
      setClientEditable(false);
      setClientDraft(null);
    } catch (error) {
      console.error('Error updating client:', error);
      const data = isHttpError(error)
        ? (error.data as Partial<ClientConflict & { code: string }> | undefined)
        : undefined;
      if (data?.code === 'client_conflict' && data.field && data.client) {
        setClientConflict({ field: data.field, client: data.client });
      } else {
        const archivedMessage = archivedConflictMessage(error);
        notifyError(
          archivedMessage ??
            (isHttpError(error)
              ? error.message
              : "Une erreur s'est produite lors de la mise à jour du client"),
        );
        if (archivedMessage) void reloadRepairAfterConflict();
      }
    } finally {
      setIsSavingClient(false);
    }
  };

  // R009-S02 (AC-06) — « Changer de client » : rattache la fiche à un autre
  // client. La fiche est relue en entier après coup : `client_repair_count`
  // (encart « Modifie le client pour ses N passages ») n'est renvoyé que par
  // `GET /:id`, jamais par ce `PATCH`.
  const handleChangeClientConfirm = async (newClientId: number) => {
    if (!repair || !id) return;
    setIsChangingClient(true);
    try {
      await updateRepair(auth.token, id, { client_id: newClientId });
      const fresh = mapRepairFromApi(
        (await fetchRepairById(id, auth.token)) as MachineRepairFromApi,
      );
      setRepair(fresh);
      setInitialRepair(fresh);
      notifySuccess('Client changé avec succès');
    } catch (error) {
      console.error('Error changing client:', error);
      notifyError(
        isHttpError(error)
          ? error.message
          : "Une erreur s'est produite lors du changement de client",
      );
    } finally {
      setIsChangingClient(false);
    }
  };

  async function persistRepair(
    data: Record<string, unknown>,
    confirmation?: StorageTransitionConfirmation,
  ) {
    await updateRepair(auth.token, id, {
      ...data,
      ...(confirmation ? { storageTransition: confirmation } : {}),
    });
    // GET supplies the image URLs, dates and client repair count.
    const saved = mapRepairFromApi(await fetchRepairById(id, auth.token));
    setRepair(saved);
    setInitialRepair(saved);
    toast.success('Fiche mise à jour avec succès', {
      id: 'successUpdateSingleRepair',
    });
    closeAllEditableSections();
  }

  async function handleUpdate(
    repairData: MachineRepair,
    initialRepairData: MachineRepair,
  ) {
    if (savingRepair.current) return;
    savingRepair.current = true;
    setLoading(true);
    const data = diffRepairFields(
      repairData as unknown as Record<string, unknown>,
      initialRepairData as unknown as Record<string, unknown>,
    );
    if ('replaced_part_list' in data) {
      data.replaced_part_list = repairPartChanges(
        repairData.replaced_part_list,
        initialRepairData.replaced_part_list,
      );
    }
    try {
      if ('state' in data || 'hivernage' in data) {
        const preview = await previewRepairStorageTransition(
          auth.token,
          id,
          data,
        );
        if (preview.movement && preview.token) {
          setPendingTransition({
            data,
            preview,
            confirmation: {
              commandId: crypto.randomUUID(),
              token: preview.token,
            },
          });
          return;
        }
      }
      await persistRepair(data);
    } catch (error) {
      notifyError(
        isHttpError(error)
          ? error.message
          : 'Mise à jour impossible. Réessayez.',
      );
      await reloadRepairAfterConflict();
    } finally {
      savingRepair.current = false;
      setLoading(false);
    }
  }

  async function confirmStorageTransition() {
    if (!pendingTransition || savingRepair.current) return;
    savingRepair.current = true;
    setLoading(true);
    try {
      await persistRepair(
        pendingTransition.data,
        pendingTransition.confirmation,
      );
      setPhysicalReminder(
        `Déplacez physiquement le robot de ${pendingTransition.preview.fromCode ?? 'sa position actuelle'} vers ${pendingTransition.preview.toCode}. Réimprimez les tickets depuis la fiche si nécessaire.`,
      );
      setPendingTransition(null);
    } catch (error) {
      notifyError(
        isHttpError(error)
          ? error.message
          : 'Réponse non reçue. Réessayez pour vérifier le même déplacement.',
      );
      if (isHttpError(error)) {
        setPendingTransition(null);
        await reloadRepairAfterConflict();
      }
      // On network errors keep the exact payload/UUID for an idempotent retry.
    } finally {
      savingRepair.current = false;
      setLoading(false);
    }
  }

  // Redémarre / met en pause le chronomètre visuel selon `start_timer` —
  // synchronisation avec `react-timer-hook`, un système externe : pas d'état
  // local posé ici. La sauvegarde du démarrage/arrêt part directement des
  // gestionnaires (`handleStartTimer`/`handleStopTimer`/`handleResetTimer`),
  // seuls points qui modifient `start_timer`, plutôt que d'un effet qui la
  // regarderait changer — ce que cet effet faisait dans l'ancien code, au
  // prix d'un rendu en cascade que la nouvelle règle de lint interdit.
  useEffect(() => {
    if (!repair) return;
    if (repair.start_timer) {
      const currentOffset = repair.working_time_in_sec * 1000;
      const startTime = repair.start_timer.getTime();
      const currentTime = new Date().getTime();
      const offsetTimestamp = new Date(
        currentTime + (currentTime - startTime + currentOffset),
      );
      reset(offsetTimestamp, true);
    } else {
      pause();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [repair?.start_timer]);

  const handleChange = (
    event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>,
  ) => {
    if (!repair) return;
    setRepair({ ...repair, [event.target.name]: event.target.value });
  };

  const handleCheckboxField = (name: string, checked: boolean) => {
    if (!repair) return;
    setRepair({ ...repair, [name]: checked });
  };

  const handleSelectField = (name: string, value: string) => {
    if (!repair) return;
    setRepair({ ...repair, [name]: value });
  };

  const toggleEditableSection = (section: EditableSection) => {
    if (readOnly || savingRepair.current || pendingTransition) return;
    const isSectionEditable = !editableSections[section];
    setEditableSections((prev) => ({ ...prev, [section]: isSectionEditable }));
    if (!isSectionEditable && repair && initialRepair) {
      const changed = diffRepairFields(
        repair as unknown as Record<string, unknown>,
        initialRepair as unknown as Record<string, unknown>,
      );
      if (Object.keys(changed).length > 0) {
        void handleUpdate(repair, initialRepair);
      }
    }
  };

  const handleAddImage = async (file: File) => {
    if (!repair || !id) return;
    try {
      const { imageUrls } = (await addImage(auth.token, id, file)) as {
        imageUrls: string[];
      };
      setInitialRepair((prev) => (prev ? { ...prev, imageUrls } : prev));
      setRepair((prev) => (prev ? { ...prev, imageUrls } : prev));
      notifySuccess('Image ajoutée avec succès');
    } catch (error) {
      console.error('Error adding image:', error);
      const archivedMessage = archivedConflictMessage(error);
      notifyError(
        archivedMessage ??
          "Une erreur s'est produite lors de l'ajout de l'image",
      );
      if (archivedMessage) void reloadRepairAfterConflict();
    }
  };

  const handleDeleteImage = async (imageUrl: string) => {
    if (!repair || !id) return;
    const imageIndex = repair.imageUrls.findIndex((url) => url === imageUrl);
    if (imageIndex === -1) return;
    setLoading(true);
    try {
      const { imageUrls } = (await deleteImage(auth.token, id, imageIndex)) as {
        imageUrls: string[];
      };
      setInitialRepair((prev) => (prev ? { ...prev, imageUrls } : prev));
      setRepair((prev) => (prev ? { ...prev, imageUrls } : prev));
      notifySuccess('Image supprimée avec succès');
    } catch (error) {
      console.error('Error deleting image:', error);
      const archivedMessage = archivedConflictMessage(error);
      notifyError(
        archivedMessage ??
          "Une erreur s'est produite lors de la suppression de l'image",
      );
      if (archivedMessage) void reloadRepairAfterConflict();
    } finally {
      setLoading(false);
    }
  };

  const handleReplacedPartsSelectionChange = (names: string[]) => {
    if (!repair || readOnly || savingRepair.current) return;
    const selected = new Set(names);
    const retained = repair.replaced_part_list.filter(
      ({ catalogPartName }) =>
        catalogPartName === null || selected.has(catalogPartName),
    );
    const present = new Set(
      retained.map(({ catalogPartName }) => catalogPartName),
    );
    const added = replacedParts
      .filter(({ name }) => selected.has(name) && !present.has(name))
      .map((part) => catalogRepairPartDraft(part));
    const next = [...retained, ...added];
    const duplicate = findDuplicateRepairPartName(next);
    if (duplicate !== null) {
      notifyError(`La pièce « ${duplicate} » figure déjà sur la fiche.`);
      return;
    }
    setRepair({ ...repair, replaced_part_list: next });
  };

  async function persistPartList(lines: RepairPart[], refreshCatalog = false) {
    if (!initialRepair || readOnly || savingRepair.current || pendingTransition)
      return false;
    savingRepair.current = true;
    setLoading(true);
    try {
      const { replaced_part_list } = await updateRepair(auth.token, id, {
        replaced_part_list: repairPartChanges(
          lines,
          initialRepair.replaced_part_list,
        ),
      });
      setRepair((current) => current && { ...current, replaced_part_list });
      setInitialRepair(
        (current) => current && { ...current, replaced_part_list },
      );
      if (refreshCatalog) void dispatch(fetchConfigAsync(auth.token));
      toast.success('Fiche mise à jour avec succès', {
        id: 'successUpdateSingleRepair',
      });
      return true;
    } catch (error) {
      notifyError(
        isHttpError(error)
          ? error.message
          : 'Mise à jour impossible. Réessayez.',
      );
      if (archivedConflictMessage(error)) await reloadRepairAfterConflict();
      return false;
    } finally {
      savingRepair.current = false;
      setLoading(false);
    }
  }

  const handleDeleteReplacedPart = (part: RepairPart) => {
    if (!repair) return;
    void persistPartList(
      repair.replaced_part_list.filter(
        (line) => repairPartKey(line) !== repairPartKey(part),
      ),
    );
  };

  function withPart(next: RepairPart, current?: RepairPart) {
    if (!repair) return [];
    return current
      ? repair.replaced_part_list.map((line) =>
          repairPartKey(line) === repairPartKey(current) ? next : line,
        )
      : [...repair.replaced_part_list, next];
  }

  const handleUpdateReplacedPartQuantity = (
    part: RepairPart,
    quantity: number,
  ) => {
    if (!repair || quantity === part.quantity) return;
    void persistPartList(withPart({ ...part, quantity }, part));
  };

  const handleSaveUniquePart = (
    part: RepairPartLine,
    addToCatalog: boolean,
    existing?: RepairPart,
  ) => {
    const next = existing
      ? { ...existing, ...part }
      : {
          ...part,
          key: crypto.randomUUID(),
          catalogPartName: null,
          addToCatalog,
        };
    return persistPartList(withPart(next, existing), addToCatalog);
  };

  const handlePickCatalogPart = (
    part: ReplacedPart,
    quantity: number,
    existing?: RepairPart,
  ) =>
    persistPartList(withPart(catalogRepairPartDraft(part, quantity), existing));

  const handleManualTimeChange = (field: ManualTimeField, value: string) => {
    if (!repair) return;
    setRepair({
      ...repair,
      working_time_in_sec: computeManualWorkingTime(
        repair.working_time_in_sec,
        field,
        value,
      ),
    });
  };
  const handleStartTimer = () => {
    if (!repair || !initialRepair) return;
    const newRepair = { ...repair, start_timer: new Date() };
    setRepair(newRepair);
    void handleUpdate(newRepair, initialRepair);
  };
  const handleStopTimer = () => {
    if (!repair || !initialRepair) return;
    const newRepair = {
      ...repair,
      working_time_in_sec: totalSeconds,
      start_timer: null,
    };
    setRepair(newRepair);
    void handleUpdate(newRepair, initialRepair);
  };
  const handleResetTimer = () => {
    if (!repair || !initialRepair) return;
    const newRepair = { ...repair, working_time_in_sec: 0, start_timer: null };
    setRepair(newRepair);
    void handleUpdate(newRepair, initialRepair);
  };

  const handleDelete = async () => {
    if (!repair || !id) return;
    setIsDeleting(true);
    try {
      await deleteRepair(auth.token, id);
      router.push('/');
    } catch (error) {
      console.error('Error deleting repair:', error);
      notifyError(
        "Une erreur s'est produite lors de la suppression de la réparation",
      );
    } finally {
      setIsDeleting(false);
    }
  };

  // Archiver (« Archiver sans sortie ») ou remettre (« Machine rendue au
  // client ») met à jour la fiche affichée sans rechargement complet
  // (R001-S05, R003-S05) : la réponse porte les colonnes de la fiche à jour
  // et le résultat de l'envoi du PDF (D-02, D-03), jamais bloquant — un échec
  // se traduit par `dropbox_pdf_pending`, qui affiche le bandeau Réessayer.
  const applyHandoverResult = (result: MachineRepairHandoverResult) => {
    const patch: Partial<MachineRepair> = {
      archived_at: result.archived_at,
      entry_date: result.entry_date,
      exit_date: result.exit_date,
      dropbox_pdf_path: result.dropbox_pdf_path,
      dropbox_pdf_uploaded_at: result.dropbox_pdf_uploaded_at,
      dropbox_pdf_pending: !result.pdf.uploaded,
    };
    setRepair((prev) => (prev ? { ...prev, ...patch } : prev));
    setInitialRepair((prev) => (prev ? { ...prev, ...patch } : prev));
    if (result.pdf.uploaded) {
      notifySuccess('Fiche archivée avec succès');
    } else {
      notifyWarning(
        `Fiche archivée, mais le PDF n'a pas été envoyé sur Dropbox : ${result.pdf.error}`,
      );
    }
  };

  const handleArchiveWithoutExit = async () => {
    if (!repair || !id) return;
    setIsArchiving(true);
    try {
      applyHandoverResult(await archiveRepair(auth.token, id));
    } catch (error) {
      console.error('Error archiving repair:', error);
      notifyError(
        isHttpError(error)
          ? error.message
          : "Une erreur s'est produite lors de l'archivage de la fiche",
      );
    } finally {
      setIsArchiving(false);
    }
  };

  const handleHandoverConfirm = async (exitDate: string) => {
    if (!repair || !id) return;
    setIsHandingOver(true);
    try {
      applyHandoverResult(await handOverRepair(auth.token, id, exitDate));
      setIsHandoverOpen(false);
    } catch (error) {
      console.error('Error handing over repair:', error);
      const archivedMessage = archivedConflictMessage(error);
      notifyError(
        archivedMessage ??
          (isHttpError(error)
            ? error.message
            : "Une erreur s'est produite lors de la remise de la machine au client"),
      );
      // Fiche déjà archivée entre-temps (409) : on ne garde pas la boîte de
      // dialogue ouverte sur une remise devenue impossible.
      if (archivedMessage) {
        setIsHandoverOpen(false);
        void reloadRepairAfterConflict();
      }
    } finally {
      setIsHandingOver(false);
    }
  };

  const handleUnarchive = async () => {
    if (!repair || !id) return;
    setIsArchiving(true);
    try {
      const { archived_at } = await unarchiveRepair(auth.token, id);
      setRepair((prev) => (prev ? { ...prev, archived_at } : prev));
      setInitialRepair((prev) => (prev ? { ...prev, archived_at } : prev));
      notifySuccess('Fiche désarchivée avec succès');
    } catch (error) {
      console.error('Error unarchiving repair:', error);
      notifyError("Une erreur s'est produite lors du désarchivage de la fiche");
    } finally {
      setIsArchiving(false);
    }
  };

  const handleCall = async () => {
    if (!repair || !initialRepair) return;
    setIsLoadingSaveCall(true);
    try {
      const newRepair = {
        ...repair,
        client_call_times: [...repair.client_call_times, new Date()],
      };
      setRepair(newRepair);
      await handleUpdate(newRepair, initialRepair);
    } catch (error) {
      console.error('Error save call:', error);
      notifyError(
        "Une erreur s'est produite lors de l'enregistrement de l'appel",
      );
    } finally {
      setIsLoadingSaveCall(false);
    }
  };

  const handleRemoveCall = async (index: number) => {
    if (!repair || !initialRepair) return;
    setIsLoadingSaveCall(true);
    try {
      const newRepair = {
        ...repair,
        client_call_times: repair.client_call_times.filter(
          (_, i) => i !== index,
        ),
      };
      setRepair(newRepair);
      await handleUpdate(newRepair, initialRepair);
    } catch (error) {
      console.error('Error remove call:', error);
      notifyError(
        "Une erreur s'est produite lors de la suppression de l'appel",
      );
    } finally {
      setIsLoadingSaveCall(false);
    }
  };

  /**
   * R002-S05 — les quatre actions PDF (télécharger, imprimer, email, Dropbox)
   * lisent `working_time_in_sec` en base : le temps en cours, tant que le
   * chronomètre tourne, n'y est pas encore enregistré (il ne l'est qu'à
   * l'arrêt). Même garde que l'ancien code, étendue à Imprimer et Dropbox.
   */
  const ensureTimerStopped = (action: string): boolean => {
    if (isRunning) {
      notifyWarning(`Arrêtez le chronomètre avant ${action}`);
      return false;
    }
    return true;
  };

  const handleDownloadPdf = async () => {
    if (!repair || !id) return;
    if (!ensureTimerStopped('de télécharger le PDF')) return;
    setIsLoadingDownload(true);
    try {
      // Le nom D-05 est relu avec le PDF : celui de l'état local date du
      // chargement de la fiche, et un nom, un téléphone ou une date d'entrée
      // modifiés depuis l'auraient rendu faux.
      const [blob, fresh] = await Promise.all([
        getRepairPdf(auth.token, id),
        fetchRepairById(id, auth.token) as Promise<MachineRepairFromApi>,
      ]);
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = fresh.pdf_file_name;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch (error) {
      console.error('Error downloading PDF:', error);
      notifyError(
        isHttpError(error)
          ? error.message
          : "Une erreur s'est produite lors du téléchargement du PDF",
      );
    } finally {
      setIsLoadingDownload(false);
    }
  };

  /**
   * « Imprimer » ouvre directement la boîte d'impression de la fiche A4
   * (retour du PO, 7 oct. 2026 : plus d'onglet PDF). Le PDF est récupéré en
   * `Blob` (en-tête `Authorization`), puis imprimé depuis une iframe cachée.
   * L'indicateur s'arrête dès le PDF reçu : Chrome fige la page pendant la
   * boîte d'impression, il ne doit pas en dépendre.
   */
  const handlePrintPdf = async () => {
    if (!id) return;
    if (!ensureTimerStopped("d'imprimer le PDF")) return;
    setIsLoadingPrint(true);
    let blob: Blob;
    try {
      blob = await getRepairPdf(auth.token, id);
    } catch (error) {
      console.error('Error printing PDF:', error);
      notifyError(
        isHttpError(error)
          ? error.message
          : "Une erreur s'est produite lors de la préparation du PDF pour impression",
      );
      return;
    } finally {
      setIsLoadingPrint(false);
    }
    void printPdfBlob(blob);
  };

  const handleSendEmail = async () => {
    if (!id) return;
    if (!ensureTimerStopped("d'envoyer l'email")) return;
    setIsLoadingSendEmail(true);
    try {
      const { message } = await sendRepairEmail(auth.token, id);
      notifySuccess(message || 'Email envoyé avec succès');
    } catch (error) {
      console.error('Error sending email:', error);
      notifyError(
        isHttpError(error)
          ? error.message
          : "Une erreur s'est produite lors de l'envoi de l'email",
      );
    } finally {
      setIsLoadingSendEmail(false);
    }
  };

  // R002-S05 — « Envoyer sur Dropbox » (ex-« Sauvegarder Google Drive »),
  // aussi utilisé par le bandeau « PDF non envoyé — Réessayer » (R003-S05,
  // AC-05) : même route, même mise à jour locale des colonnes Dropbox.
  const handleSendDropbox = async () => {
    if (!repair || !id) return;
    if (!ensureTimerStopped("d'envoyer le PDF sur Dropbox")) return;
    setIsLoadingDropbox(true);
    try {
      const { dropbox_pdf_path, dropbox_pdf_uploaded_at } =
        await sendRepairToDropbox(auth.token, id);
      const patch = {
        dropbox_pdf_path,
        dropbox_pdf_uploaded_at,
        dropbox_pdf_pending: false,
      };
      setRepair((prev) => (prev ? { ...prev, ...patch } : prev));
      setInitialRepair((prev) => (prev ? { ...prev, ...patch } : prev));
      notifySuccess('Envoyé sur Dropbox avec succès');
    } catch (error) {
      console.error('Error sending to Dropbox:', error);
      notifyError(
        isHttpError(error)
          ? error.message
          : "Une erreur s'est produite lors de l'envoi sur Dropbox",
      );
    } finally {
      setIsLoadingDropbox(false);
    }
  };

  // R003-S05 — dates d'entrée et de sortie : enregistrement immédiat par
  // `PATCH`, comme le chronomètre ou l'historique d'appels. `null` efface la
  // sortie. Un 400 (sortie avant l'entrée) ou un 409 (fiche archivée entre
  // deux onglets) revient à la valeur précédente, message du serveur affiché
  // tel quel.
  const handleDateFieldChange = async (
    field: 'entry_date' | 'exit_date',
    isoDay: string | null,
  ) => {
    if (!repair || !id) return;
    const previous = repair[field];
    setRepair((prev) => (prev ? { ...prev, [field]: isoDay } : prev));
    setInitialRepair((prev) => (prev ? { ...prev, [field]: isoDay } : prev));
    try {
      await updateRepair(auth.token, id, { [field]: isoDay });
      notifySuccess('Fiche mise à jour avec succès');
    } catch (error) {
      console.error(`Error updating ${field}:`, error);
      setRepair((prev) => (prev ? { ...prev, [field]: previous } : prev));
      setInitialRepair((prev) =>
        prev ? { ...prev, [field]: previous } : prev,
      );
      const archivedMessage = archivedConflictMessage(error);
      notifyError(
        archivedMessage ??
          (isHttpError(error)
            ? error.message
            : "Une erreur s'est produite lors de la mise à jour de la date"),
      );
      if (archivedMessage) void reloadRepairAfterConflict();
    }
  };

  const handleEntryDateChange = (date: Date) =>
    void handleDateFieldChange('entry_date', dayjs(date).format('YYYY-MM-DD'));

  const handleExitDateChange = (date: Date | undefined) =>
    void handleDateFieldChange(
      'exit_date',
      date ? dayjs(date).format('YYYY-MM-DD') : null,
    );

  // R002 (impression-comptoir) — « Imprimer les tickets » demande à l'API de
  // les imprimer sur la Toshiba du comptoir. Disponible sur une fiche active
  // comme archivée (D-18) : pas de garde d'état ici. Un appel au comptoir peut
  // porter un indicateur : il n'y a pas de `print()` pour figer la page.
  const handlePrintTickets = async () => {
    if (!id || isPrintingTickets) return;
    setIsPrintingTickets(true);
    try {
      await printRepairTicketsAtCounter(auth.token, id);
      notifySuccess(COUNTER_PRINT_SUCCESS_MESSAGE);
    } catch (error) {
      console.error('Error printing tickets at the counter:', error);
      // Double clic : rien à proposer, l'impression précédente est en cours.
      if (isHttpError(error) && error.status === 409) {
        notifyError(describeCounterPrintError(error));
      } else {
        setCounterPrintError(describeCounterPrintError(error));
      }
    } finally {
      setIsPrintingTickets(false);
    }
  };

  // R004-S04 — « Imprimer sur ce poste » : l'ancien chemin, proposé seulement
  // par la modale de secours quand le comptoir échoue (retour du PO, 7 oct.).
  //
  // Aucun indicateur de chargement : la modale d'impression du navigateur est
  // le retour visuel, et Chrome fige la page tant qu'elle est ouverte. Un
  // chargement attaché à `print()` restait donc affiché pendant toute la
  // modale (jusqu'au « Plus » qui tourne sans fin) et aucun minuteur ne
  // pouvait le libérer. On ne garde que la récupération du HTML, sans attendre
  // l'impression.
  const handlePrintTicketsHere = async () => {
    if (!id) return;
    try {
      const html = await getRepairTicketHtml(auth.token, id);
      void printHtml(html);
    } catch (error) {
      console.error('Error printing tickets:', error);
      notifyError(
        isHttpError(error)
          ? error.message
          : 'Impossible de charger les tickets. Réessayez.',
      );
    }
  };

  const handleCalendarEventCreate = () => {
    setCalendarEventError(null);
    setIsCalendarEventModalOpen(true);
  };

  const handleCalendarEventConfirm = async (eventData: CalendarEventData) => {
    if (!repair || !id) return;
    setIsLoadingCalendarEvent(true);
    setCalendarEventError(null);
    try {
      const response = await createRepairCalendarEvent(auth.token, {
        repairId: parseInt(id, 10),
        title: eventData.title,
        description: eventData.description,
        startDate: eventData.startDate.toISOString(),
        endDate: eventData.endDate.toISOString(),
        isFullDay: eventData.isFullDay,
      });

      if (response.success && response.repair) {
        setRepair((prev) => (prev ? { ...prev, ...response.repair } : prev));
        setInitialRepair((prev) =>
          prev ? { ...prev, ...response.repair } : prev,
        );
        notifySuccess("Événement ajouté à l'agenda avec succès");
      }
    } catch (error) {
      console.error('Error creating calendar event:', error);
      setCalendarEventError(
        "Une erreur s'est produite lors de la création de l'événement",
      );
      notifyError(
        "Une erreur s'est produite lors de la création de l'événement",
      );
    } finally {
      setIsLoadingCalendarEvent(false);
    }
  };

  const handleCalendarEventView = () => {
    if (!repair?.eventId) return;
    const calendarIdCleaned = String(repair.calendarId).replace(
      'roup.calendar.google.com',
      '',
    );
    const rawId = `${repair.eventId} ${calendarIdCleaned}`;
    const idBase64 = btoa(rawId);
    window.open(
      `https://calendar.google.com/calendar/u/0/r/eventedit/${idBase64}`,
      '_blank',
    );
  };

  if (notFound) {
    return (
      <div>
        <EmptyState
          icon={SearchX}
          title="Réparation introuvable"
          description="Cette fiche n'existe pas ou a été supprimée."
        />
      </div>
    );
  }

  if (loading && !repair) {
    return (
      <div className="flex h-[60vh] items-center justify-center">
        <Spinner size="lg" label="Chargement de la fiche…" />
      </div>
    );
  }

  // R009-S02 (AC-05) — même traitement du conflit que la fiche client (AC-02) :
  // le champ en cause, un lien vers le client existant et « Fusionner avec ce
  // client ». La fusion elle-même est construite en R009-S04.
  const renderClientConflict = (field: 'phone' | 'email') => {
    if (!repair || !clientConflict || clientConflict.field !== field) {
      return undefined;
    }
    const { client } = clientConflict;
    const name =
      `${client.firstName} ${client.lastName}`.trim() || `n° ${client.id}`;
    return (
      <span className="flex flex-wrap items-center gap-x-2">
        <span>
          Un client a déjà {field === 'phone' ? 'ce téléphone' : 'cet email'} :{' '}
          {name}.
        </span>
        <Link href={`/clients/${client.id}`} className="underline">
          Voir ce client
        </Link>
        <Link
          href={`/clients/fusionner?a=${repair.client.id}&b=${client.id}`}
          className="underline"
        >
          Fusionner avec ce client
        </Link>
      </span>
    );
  };

  const renderSectionToggle = (section: EditableSection) => (
    <button
      type="button"
      className="rounded p-1 text-muted-foreground hover:bg-accent hover:text-foreground disabled:pointer-events-none disabled:opacity-40"
      disabled={readOnly || loading || Boolean(pendingTransition)}
      onClick={() => toggleEditableSection(section)}
      aria-label={editableSections[section] ? 'Enregistrer' : 'Modifier'}
    >
      {editableSections[section] ? (
        <Save className="size-4" />
      ) : (
        <Pencil className="size-4" />
      )}
    </button>
  );

  // Sections Détails et Coordonnées : en lecture, libellés et valeurs
  // s'alignent en colonnes (grille de quatre colonnes, chaque champ en occupe
  // deux par sous-grille, un champ large toute la ligne) ; en édition, les
  // champs empilés se rangent sur deux colonnes.
  const fieldsGridClass = (editable: boolean) =>
    editable
      ? 'grid grid-cols-1 items-end gap-3 sm:grid-cols-2'
      : 'grid grid-cols-[auto_minmax(0,1fr)] items-baseline gap-x-3 gap-y-2.5 sm:grid-cols-[auto_minmax(0,1fr)_auto_minmax(0,1fr)]';
  const fieldClass = (editable: boolean) =>
    editable ? undefined : 'col-span-2 grid grid-cols-subgrid items-baseline';
  const wideFieldClass = (editable: boolean) =>
    editable
      ? 'sm:col-span-2'
      : 'col-span-full grid grid-cols-subgrid items-baseline sm:[&>:last-child]:col-span-3';
  const detailsEditable = !!editableSections.repairDetails;
  const detailFieldClass = fieldClass(detailsEditable);

  const renderCheckboxField = (
    label: string,
    name: 'warranty' | 'devis' | 'hivernage',
    value: boolean,
    suffix = '',
  ) => {
    if (!repair) return null;
    if (editableSections.repairDetails) {
      return (
        <label className="flex items-center gap-2 text-sm">
          <Checkbox
            checked={value}
            onCheckedChange={(checked) =>
              handleCheckboxField(name, checked === true)
            }
          />
          {label}
        </label>
      );
    }
    return (
      <div
        className={cn('flex items-baseline gap-2 text-sm', detailFieldClass)}
      >
        <span className="font-medium text-muted-foreground">{label} :</span>
        <span>
          {value ? 'Oui' : 'Non'}
          {suffix}
        </span>
      </div>
    );
  };

  // L'application est pleine largeur pour ses tableaux ; la fiche, en deux
  // colonnes de champs, garde l'ancienne borne de 1600 px pour rester lisible.
  return (
    <div className="flex w-full flex-col gap-4">
      <StorageTransitionDialogs
        preview={pendingTransition?.preview ?? null}
        reminder={physicalReminder}
        busy={loading}
        onCancel={() => {
          setPendingTransition(null);
          void reloadRepairAfterConflict();
        }}
        onConfirm={() => void confirmStorageTransition()}
        onAcknowledge={() => setPhysicalReminder(null)}
      />
      {loading && repair && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-transparent">
          <Spinner size="lg" />
        </div>
      )}

      {id && (
        <RepairHeader
          id={id}
          onDelete={handleDelete}
          isDeleting={isDeleting}
          onDownloadPdf={handleDownloadPdf}
          isLoadingDownload={isLoadingDownload}
          onPrintPdf={handlePrintPdf}
          isLoadingPrint={isLoadingPrint}
          onSendEmail={handleSendEmail}
          isLoadingEmail={isLoadingSendEmail}
          onSendDropbox={handleSendDropbox}
          isLoadingDropbox={isLoadingDropbox}
          onCall={handleCall}
          loadingCall={isLoadingSaveCall}
          callCount={repair?.client_call_times.length ?? 0}
          onOpenCallHistory={() => setIsCallTimesModalOpen(true)}
          hasCalendarEvent={!!repair?.eventId}
          onCalendarEventCreate={handleCalendarEventCreate}
          onCalendarEventView={handleCalendarEventView}
          loadingCalendarEvent={isLoadingCalendarEvent}
          onPrintTickets={handlePrintTickets}
          isLoadingPrintTickets={isPrintingTickets}
          readOnly={readOnly}
          archivedAt={repair?.archived_at ?? null}
          onUnarchive={handleUnarchive}
          isArchiving={isArchiving}
          onHandoverOpen={() => setIsHandoverOpen(true)}
          onArchiveWithoutExit={handleArchiveWithoutExit}
          invoiceAction={
            repair &&
            (repair.serviceInvoice ? (
              <Button
                type="button"
                variant="outline"
                nativeButton={false}
                render={<Link href={`/factures/${repair.serviceInvoice.id}`} />}
              >
                <FileText />
                Facture {repair.serviceInvoice.invoiceNumber}
                <StatusBadge
                  tone={getInvoiceStatusTone(
                    repair.serviceInvoice.status as ServiceInvoiceStatus,
                  )}
                >
                  {getInvoiceStatusLabel(
                    repair.serviceInvoice.status as ServiceInvoiceStatus,
                  )}
                </StatusBadge>
              </Button>
            ) : (
              // R009-S05 (AC-08) — création de facture depuis la fiche,
              // remplie avec la fiche et son client.
              <Button
                type="button"
                variant="outline"
                nativeButton={false}
                render={<Link href={`/factures/nouveau?fiche=${repair.id}`} />}
              >
                <FileText />
                Créer la facture
              </Button>
            ))
          }
          details={
            repair && (
              <>
                <RepairDatesSection
                  entryDate={repair.entry_date ?? repair.createdAt}
                  exitDate={repair.exit_date}
                  disabled={readOnly}
                  onEntryDateChange={handleEntryDateChange}
                  onExitDateChange={handleExitDateChange}
                />
                {repair.dropbox_pdf_uploaded_at && (
                  <span className="text-sm text-muted-foreground">
                    PDF envoyé sur Dropbox le{' '}
                    {dayjs(repair.dropbox_pdf_uploaded_at)
                      .tz('Europe/Brussels')
                      .format('DD/MM/YYYY [à] HH:mm')}
                  </span>
                )}
              </>
            )
          }
        />
      )}

      {repair?.dropbox_pdf_pending && (
        <Alert variant="destructive">
          <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
            <span>PDF non envoyé — le dernier envoi sur Dropbox a échoué</span>
            <Button
              type="button"
              size="sm"
              variant="destructive"
              onClick={() => void handleSendDropbox()}
              disabled={isLoadingDropbox}
            >
              {isLoadingDropbox ? <Spinner size="sm" /> : 'Réessayer'}
            </Button>
          </AlertDescription>
        </Alert>
      )}

      <HandoverDialog
        open={isHandoverOpen}
        onOpenChange={setIsHandoverOpen}
        state={repair?.state ?? null}
        loading={isHandingOver}
        onConfirm={handleHandoverConfirm}
      />

      <CounterPrintFailedDialog
        message={counterPrintError}
        onClose={() => setCounterPrintError(null)}
        onRetry={() => {
          setCounterPrintError(null);
          void handlePrintTickets();
        }}
        onPrintHere={() => {
          setCounterPrintError(null);
          void handlePrintTicketsHere();
        }}
      />

      <CallHistoryDialog
        open={isCallTimesModalOpen}
        onOpenChange={setIsCallTimesModalOpen}
        callTimes={repair?.client_call_times ?? []}
        onRemove={(index) => void handleRemoveCall(index)}
        readOnly={readOnly}
      />

      {repair && (
        <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
          {/* Colonne gauche : détails + informations techniques */}
          <div className="flex flex-col gap-4">
            <Card>
              <CardHeader className="flex items-center gap-2">
                <CardTitle className="text-lg font-semibold">Détails</CardTitle>
                {renderSectionToggle('repairDetails')}
              </CardHeader>
              <CardContent className="flex flex-col gap-3">
                <div className={fieldsGridClass(detailsEditable)}>
                  <RepairSelect
                    label="Type de machine"
                    name="machine_type_name"
                    value={repair.machine_type_name}
                    options={machineType}
                    editable={!!editableSections.repairDetails}
                    onChange={(v) => handleSelectField('machine_type_name', v)}
                    className={detailFieldClass}
                  />
                  <RepairField
                    label="Type"
                    name="repair_or_maintenance"
                    value={repair.repair_or_maintenance}
                    editable={!!editableSections.repairDetails}
                    onChange={handleChange}
                    className={detailFieldClass}
                  />
                  <RepairSelect
                    label="Marque"
                    name="brand_name"
                    value={repair.brand_name}
                    options={brands}
                    editable={!!editableSections.repairDetails}
                    onChange={(v) => handleSelectField('brand_name', v)}
                    className={detailFieldClass}
                  />
                  <RepairField
                    label="Code du robot"
                    name="robot_code"
                    value={repair.robot_code || ''}
                    editable={!!editableSections.repairDetails}
                    onChange={handleChange}
                    className={detailFieldClass}
                  />
                  <RepairSelect
                    label="Type de robot"
                    name="robot_type_name"
                    value={repair.robot_type_name || ''}
                    options={robotType}
                    editable={!!editableSections.repairDetails}
                    onChange={(v) => handleSelectField('robot_type_name', v)}
                    className={detailFieldClass}
                  />
                  {renderCheckboxField(
                    'Garantie',
                    'warranty',
                    repair.warranty ?? false,
                  )}
                  {renderCheckboxField(
                    'Devis',
                    'devis',
                    repair.devis,
                    getSuffixPrice(repair.devis, priceDevis),
                  )}
                  {renderCheckboxField(
                    'Hivernage',
                    'hivernage',
                    repair.hivernage,
                    getSuffixPrice(repair.hivernage, priceHivernage),
                  )}
                </div>
                <RepairField
                  label="Description"
                  name="fault_description"
                  value={repair.fault_description}
                  editable={!!editableSections.repairDetails}
                  isMultiline
                  onChange={handleChange}
                />
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex items-center gap-2">
                <CardTitle className="text-lg font-semibold">
                  Informations techniques
                </CardTitle>
                {renderSectionToggle('technicalInfo')}
              </CardHeader>
              <CardContent className="flex flex-col gap-3">
                <div className="grid grid-cols-1 items-center gap-3 sm:grid-cols-2">
                  <RepairSelect
                    label="État"
                    name="state"
                    value={repair.state || 'Non commencé'}
                    options={Object.keys(colorByState).filter(
                      (state) =>
                        state !== 'Terminé et en hivernage' || repair.hivernage,
                    )}
                    editable={!!editableSections.technicalInfo}
                    onChange={(v) => handleSelectField('state', v)}
                    colorByValue={colorByState}
                  />
                  <RepairStoragePanel
                    key={`${repair.id}-${initialRepair?.state}`}
                    id={repair.id}
                    token={auth.token}
                    machineType={repair.machine_type_name}
                    exited={!!repair.exit_date}
                    onPrint={() => void handlePrintTickets()}
                    printing={isPrintingTickets}
                  />
                </div>
                <RepairField
                  label="Dernier appel au client"
                  name="last_client_call_time"
                  value={
                    repair.client_call_times.length
                      ? repair.client_call_times[
                          repair.client_call_times.length - 1
                        ].toLocaleString('fr-FR')
                      : 'Aucun appel'
                  }
                  editable={false}
                  onChange={() => {}}
                  endAdornment={
                    repair.client_call_times.length ? (
                      <CheckCircle2 className="size-4 text-success" />
                    ) : undefined
                  }
                />
                <RepairSelect
                  label="Réparateur"
                  name="repairer_name"
                  value={repair.repairer_name || 'Non attribué'}
                  options={repairerNames}
                  editable={!!editableSections.technicalInfo}
                  onChange={(v) => handleSelectField('repairer_name', v)}
                  className="max-w-sm"
                />
                <RepairField
                  label="Remarques atelier"
                  name="remark"
                  value={repair.remark ?? ''}
                  editable={!!editableSections.technicalInfo}
                  isMultiline
                  onChange={handleChange}
                />

                <WorkingTimeEditor
                  workingTimeInSec={repair.working_time_in_sec}
                  editable={!!editableSections.technicalInfo}
                  isRunning={isRunning}
                  hours={hours}
                  days={days}
                  minutes={minutes}
                  seconds={seconds}
                  onManualTimeChange={handleManualTimeChange}
                  onStart={handleStartTimer}
                  onStop={handleStopTimer}
                  onReset={handleResetTimer}
                  readOnly={readOnly}
                />
                <div className="flex items-baseline gap-2 text-sm">
                  <span className="font-medium text-muted-foreground">
                    Total temps :
                  </span>
                  <span className="font-semibold">
                    {getWorkingTimePrice(repair, hourlyRate)}
                  </span>
                </div>

                <ReplacedPartsSection
                  values={repair.replaced_part_list}
                  possibleValues={replacedParts}
                  editable={!!editableSections.technicalInfo}
                  onSelectionChange={handleReplacedPartsSelectionChange}
                  onQuantityChange={handleUpdateReplacedPartQuantity}
                  onDelete={handleDeleteReplacedPart}
                  onSaveUnique={handleSaveUniquePart}
                  onPickCatalog={handlePickCatalogPart}
                  readOnly={readOnly}
                  saving={loading || Boolean(pendingTransition)}
                />
                <div className="flex items-baseline gap-2 text-sm">
                  <span className="font-medium text-muted-foreground">
                    Total pièces :
                  </span>
                  <span className="font-semibold">
                    {getTotalPriceParts(repair)}
                  </span>
                </div>
                <div className="flex items-baseline gap-2 text-sm">
                  <span className="font-medium text-muted-foreground">
                    Total :
                  </span>
                  <span className="font-semibold">
                    {getTotalPrice(repair, hourlyRate, priceHivernage)}
                  </span>
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Colonne droite : coordonnées client, signature, photos */}
          <div className="flex flex-col gap-4">
            <Card>
              <CardHeader className="flex flex-wrap items-center gap-2">
                <CardTitle className="text-lg font-semibold">
                  Coordonnées du client
                </CardTitle>
                {!readOnly && (
                  <button
                    type="button"
                    className="rounded p-1 text-muted-foreground hover:bg-accent hover:text-foreground disabled:pointer-events-none disabled:opacity-40"
                    disabled={isSavingClient}
                    onClick={() =>
                      clientEditable
                        ? void handleSaveClient()
                        : startEditClient()
                    }
                    aria-label={clientEditable ? 'Enregistrer' : 'Modifier'}
                  >
                    {clientEditable ? (
                      <Save className="size-4" />
                    ) : (
                      <Pencil className="size-4" />
                    )}
                  </button>
                )}
                <div className="ml-auto flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    nativeButton={false}
                    render={<Link href={`/clients/${repair.client.id}`} />}
                  >
                    Voir le client
                  </Button>
                  {!readOnly && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => setIsChangeClientOpen(true)}
                    >
                      <Repeat />
                      Changer de client
                    </Button>
                  )}
                </div>
              </CardHeader>
              <CardContent className="flex flex-col gap-3">
                {clientEditable && (
                  <p className="text-xs text-muted-foreground">
                    {repair.client_repair_count > 1
                      ? `Modifie le client pour ses ${repair.client_repair_count} passages.`
                      : 'Modifie le client de son seul passage.'}
                  </p>
                )}
                <div className={fieldsGridClass(clientEditable)}>
                  <RepairField
                    label="Prénom"
                    name="firstName"
                    value={
                      clientEditable && clientDraft
                        ? clientDraft.firstName
                        : repair.client.firstName
                    }
                    editable={clientEditable}
                    onChange={handleClientDraftChange}
                    className={fieldClass(clientEditable)}
                  />
                  <RepairField
                    label="Nom"
                    name="lastName"
                    value={
                      clientEditable && clientDraft
                        ? clientDraft.lastName
                        : repair.client.lastName
                    }
                    editable={clientEditable}
                    onChange={handleClientDraftChange}
                    className={fieldClass(clientEditable)}
                  />
                  <RepairField
                    label="Adresse"
                    name="address"
                    value={
                      clientEditable && clientDraft
                        ? clientDraft.address
                        : repair.client.address
                    }
                    editable={clientEditable}
                    onChange={handleClientDraftChange}
                    className={wideFieldClass(clientEditable)}
                  />
                  <RepairField
                    label="Code postal"
                    name="postalCode"
                    value={
                      clientEditable && clientDraft
                        ? clientDraft.postalCode
                        : (repair.client.postalCode ?? '')
                    }
                    editable={clientEditable}
                    onChange={handleClientDraftChange}
                    className={fieldClass(clientEditable)}
                  />
                  <RepairField
                    label="Ville"
                    name="city"
                    value={
                      clientEditable && clientDraft
                        ? clientDraft.city
                        : (repair.client.city ?? '')
                    }
                    editable={clientEditable}
                    onChange={handleClientDraftChange}
                    className={fieldClass(clientEditable)}
                  />
                  <RepairField
                    label="Téléphone"
                    name="phone"
                    value={
                      clientEditable && clientDraft
                        ? clientDraft.phone
                        : repair.client.phone
                    }
                    editable={clientEditable}
                    onChange={handleClientDraftChange}
                    className={fieldClass(clientEditable)}
                    error={renderClientConflict('phone')}
                  />
                  <RepairField
                    label="Email"
                    name="email"
                    value={
                      clientEditable && clientDraft
                        ? clientDraft.email
                        : repair.client.email
                    }
                    editable={clientEditable}
                    onChange={handleClientDraftChange}
                    className={wideFieldClass(clientEditable)}
                    error={renderClientConflict('email')}
                  />
                </div>

                <div className="flex flex-col gap-1">
                  {repair.signatureUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={repair.signatureUrl}
                      alt="Signature client"
                      loading="lazy"
                      width={150}
                      className="bg-white"
                    />
                  ) : (
                    <span className="text-sm text-muted-foreground">
                      Pas de signature disponible
                    </span>
                  )}
                  <span className="text-xs text-muted-foreground">
                    Signature client
                  </span>
                </div>

                {/* `key` : remonte le bouton à chaque changement de fiche ou
                    de client (AC-06), pour qu'il se recharge sans `setState`
                    synchrone dans son effet. */}
                {id && (
                  <RelatedRepairsButton
                    key={`${id}-${repair.client.id}`}
                    id={id}
                    token={auth.token}
                  />
                )}
              </CardContent>
            </Card>

            <Card>
              <CardContent>
                <PhotosSection
                  imageUrls={repair.imageUrls}
                  onAdd={handleAddImage}
                  onDelete={handleDeleteImage}
                  readOnly={readOnly}
                />
              </CardContent>
            </Card>
          </div>
        </div>
      )}

      <CalendarEventDialog
        open={isCalendarEventModalOpen}
        onOpenChange={setIsCalendarEventModalOpen}
        onConfirm={handleCalendarEventConfirm}
        repair={repair}
        loading={isLoadingCalendarEvent}
        error={calendarEventError}
      />

      {repair && (
        <ChangeClientDialog
          open={isChangeClientOpen}
          onOpenChange={setIsChangeClientOpen}
          currentClientId={repair.client.id}
          onConfirm={handleChangeClientConfirm}
          loading={isChangingClient}
        />
      )}
    </div>
  );
}
