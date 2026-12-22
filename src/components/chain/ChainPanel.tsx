import { useState } from 'react';
import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { useStudioStore } from '../../stores/studioStore';
import type { ModuleState, ModuleType } from '../../types';
import { IMPLEMENTED_TYPES } from '../../audio/effects/paramSpecs';
import { isAmpType, MODULE_LABEL } from './moduleLabels';

interface RowProps {
  module: ModuleState;
  index: number;
  total: number;
  selected: boolean;
  canEdit: boolean;
  onSelect: () => void;
  onBypass: (enabled: boolean) => void;
  onMove: (index: number, direction: -1 | 1) => void;
  onRemove: () => void;
}

function SortableModuleRow({
  module,
  index,
  total,
  selected,
  canEdit,
  onSelect,
  onBypass,
  onMove,
  onRemove,
}: RowProps) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: module.id,
    disabled: !canEdit,
  });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    zIndex: isDragging ? 10 : undefined,
    opacity: isDragging ? 0.75 : 1,
  };

  return (
    <li
      ref={setNodeRef}
      style={style}
      className={`rounded-lg border p-3 transition-colors ${
        selected ? 'border-gv-amber/70 bg-gv-amber/10' : 'border-gv-line bg-gv-panel-2'
      }`}
    >
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          className="cursor-grab touch-none rounded border border-gv-line px-2 py-1 text-xs text-gv-muted active:cursor-grabbing disabled:opacity-30"
          aria-label={`Arrastrar ${MODULE_LABEL[module.type]}`}
          disabled={!canEdit}
          {...attributes}
          {...listeners}
        >
          ⋮⋮
        </button>
        <span className="w-6 text-xs tabular-nums text-gv-muted">{index + 1}</span>
        <button
          type="button"
          className="min-w-0 flex-1 truncate text-left text-sm font-semibold text-gv-text"
          aria-pressed={selected}
          onClick={onSelect}
        >
          {MODULE_LABEL[module.type]}
        </button>
        <label className="flex items-center gap-1 text-xs text-gv-muted">
          <input
            type="checkbox"
            checked={module.enabled}
            aria-label={
              isAmpType(module.type)
                ? `Encendido de ${MODULE_LABEL[module.type]}`
                : `Bypass de ${MODULE_LABEL[module.type]}`
            }
            onChange={(event) => onBypass(event.target.checked)}
          />
          {isAmpType(module.type)
            ? module.enabled
              ? 'ON'
              : 'OFF'
            : module.enabled
              ? 'Activo'
              : 'Bypass'}
        </label>
        <button
          type="button"
          className="rounded border border-gv-line px-2 py-1 text-xs disabled:opacity-30"
          aria-label={`Subir ${MODULE_LABEL[module.type]}`}
          disabled={!canEdit || index === 0}
          onClick={() => onMove(index, -1)}
        >
          ↑
        </button>
        <button
          type="button"
          className="rounded border border-gv-line px-2 py-1 text-xs disabled:opacity-30"
          aria-label={`Bajar ${MODULE_LABEL[module.type]}`}
          disabled={!canEdit || index === total - 1}
          onClick={() => onMove(index, 1)}
        >
          ↓
        </button>
        <button
          type="button"
          className="rounded border border-gv-red/50 px-2 py-1 text-xs text-gv-red disabled:opacity-30"
          aria-label={`Eliminar ${MODULE_LABEL[module.type]}`}
          disabled={!canEdit}
          onClick={onRemove}
        >
          Eliminar
        </button>
      </div>
    </li>
  );
}

export default function ChainPanel() {
  const session = useStudioStore((state) => state.session);
  const chain = useStudioStore((state) => state.chain);
  const addModule = useStudioStore((state) => state.addModule);
  const removeModule = useStudioStore((state) => state.removeModule);
  const reorderModules = useStudioStore((state) => state.reorderModules);
  const setBypass = useStudioStore((state) => state.setBypass);
  const selectModule = useStudioStore((state) => state.selectModule);

  const [addType, setAddType] = useState<ModuleType>('overdrive');
  const canEdit = session !== 'disconnected';

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const move = (index: number, direction: -1 | 1): void => {
    const target = index + direction;
    if (target < 0 || target >= chain.modules.length) return;
    const ids = chain.modules.map((module) => module.id);
    const [moved] = ids.splice(index, 1);
    if (!moved) return;
    ids.splice(target, 0, moved);
    reorderModules(ids);
  };

  const handleDragEnd = (event: DragEndEvent): void => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const oldIndex = chain.modules.findIndex((module) => module.id === active.id);
    const newIndex = chain.modules.findIndex((module) => module.id === over.id);
    if (oldIndex < 0 || newIndex < 0) return;
    reorderModules(arrayMove(chain.modules, oldIndex, newIndex).map((module) => module.id));
  };

  return (
    <section className="gv-panel p-5" aria-label="Cadena de efectos">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="gv-title">Cadena</p>
          <h2 className="mt-1 text-lg font-semibold">Orden de procesamiento</h2>
        </div>
        <div className="flex items-center gap-2">
          <select
            aria-label="Tipo de módulo a añadir"
            className="rounded-lg border border-gv-line bg-gv-panel-2 px-3 py-2 text-sm text-gv-text"
            value={addType}
            onChange={(event) => setAddType(event.target.value as ModuleType)}
          >
            {IMPLEMENTED_TYPES.map((type) => (
              <option key={type} value={type}>
                {MODULE_LABEL[type]}
              </option>
            ))}
          </select>
          <button
            type="button"
            className="rounded-lg bg-gv-amber px-3 py-2 text-sm font-semibold text-gv-bg disabled:opacity-40"
            disabled={!canEdit}
            onClick={() => addModule(addType)}
          >
            Añadir
          </button>
        </div>
      </div>

      <p className="mt-2 text-xs text-gv-muted">
        Arrastra desde el asa (o pulsa Espacio sobre ella y usa las flechas) o usa los botones ↑/↓.
      </p>

      {chain.modules.length === 0 ? (
        <p className="mt-4 text-sm text-gv-muted">
          Autoriza la entrada para cargar la cadena por defecto del estudio.
        </p>
      ) : (
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
          <SortableContext
            items={chain.modules.map((module) => module.id)}
            strategy={verticalListSortingStrategy}
          >
            <ol className="mt-4 space-y-2">
              {chain.modules.map((module, index) => (
                <SortableModuleRow
                  key={module.id}
                  module={module}
                  index={index}
                  total={chain.modules.length}
                  selected={chain.selectedModuleId === module.id}
                  canEdit={canEdit}
                  onSelect={() => selectModule(module.id)}
                  onBypass={(enabled) => setBypass(module.id, enabled)}
                  onMove={move}
                  onRemove={() => removeModule(module.id)}
                />
              ))}
            </ol>
          </SortableContext>
        </DndContext>
      )}
    </section>
  );
}
