import { useEffect } from 'react';
import { useBlocker, useParams, useSearchParams } from 'react-router';
import { DraftSaveIndicator as SaveIndicator } from '@/components/DraftSaveIndicator';
import { DayIcon, ProgramIcon, SectionIcon, SpreadsheetIcon } from '@/components/icons';
import { Dialog } from '@/components/Dialog';
import { Tabs } from '@/components/controls';
import { EditableText } from '@/components/EditableText';
import { Alert, Badge, Breadcrumb, Button, EmptyState, PageHeader, Panel, SectionTitle } from '@/components/ui';
import { friendlyError } from '@/features/clients/api';
import { Banners, EditorSkeleton } from '@/features/programs/ProgramEditorPage';
import { GridView } from '@/features/programs/GridView';
import { ProgramDetailsFields, ProgramView } from '@/features/programs/ProgramView';
import { SessionView } from '@/features/programs/SessionView';
import { useProgramZoom, ZoomControl } from '@/features/programs/ProgramZoom';
import { DraftEditorContext, useDraftEditor } from '@/features/programs/useDraftEditor';
import { SERVICE_SHORT_LABELS } from '@/lib/services';
import { templateStore, useTemplate, type TemplateRow } from './api';

type View = 'program' | 'grid' | 'session';

/** Edits a template in place with the same Spreadsheet, List View and Session editors as a program. No publishing (decision 0104). */
export function TemplateEditorPage() {
  const { templateId } = useParams();
  const template = useTemplate(templateId);
  if (template.isPending) return <EditorSkeleton label="Loading template" />;
  if (template.error) return <Alert title="Could not load template">{friendlyError(template.error)}</Alert>;
  if (!template.data) return <EmptyState title="Template not found">The template does not exist.</EmptyState>;
  return <Editor key={template.data.id} template={template.data} />;
}

function Editor({ template }: { template: TemplateRow }) {
  const editor = useDraftEditor({ id: template.id, service: template.service }, templateStore);
  const { state } = editor;
  const [params, setParams] = useSearchParams();
  const requested = params.get('view');
  const view: View = requested === 'program' || requested === 'session' ? requested : 'grid';
  const zoom = useProgramZoom();
  const archived = template.archived_at !== null;

  // Leaving with unsaved or refused edits asks first, in-app and on reload/close.
  const blocker = useBlocker(({ currentLocation, nextLocation }) => editor.hasUnsavedWork && currentLocation.pathname !== nextLocation.pathname);
  useEffect(() => {
    if (!editor.hasUnsavedWork) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [editor.hasUnsavedWork]);

  const back = <Breadcrumb trail={[{ label: 'Templates', to: '/coach/templates' }]} className="" />;
  if (state.saveState === 'loading') return <EditorSkeleton label="Loading template" back={back} />;
  if (!state.draft) return <div className="grid gap-5"><div>{back}</div><Alert title="Could not load the template">{state.error}</Alert></div>;

  return (
    <DraftEditorContext.Provider value={editor}>
      <div className="grid gap-5" onKeyDown={(e) => {
        if (archived || !(e.ctrlKey || e.metaKey) || e.altKey) return;
        if ((e.target as HTMLElement).closest('input, textarea, select, [contenteditable="true"]')) return;
        const key = e.key.toLowerCase();
        if (key === 'z' || (key === 'y' && e.ctrlKey)) {
          e.preventDefault();
          if (e.shiftKey || key === 'y') editor.redo();
          else editor.undo();
        }
      }}>
        <Breadcrumb trail={[{ label: 'Templates', to: '/coach/templates' }]} current={state.draft.title.trim() || template.title} className="" />
        <PageHeader
          title={<EditableText value={state.draft.title.trim() || template.title} initial={state.draft.title} label="template name" disabled={archived}
            onSave={(title) => editor.dispatch([{ type: 'updateProgram', patch: { title } }])} />}
          subtitle={<span className="inline-flex flex-wrap items-center gap-2"><Badge>{SERVICE_SHORT_LABELS[template.service]}</Badge><Badge tone="gold">Template</Badge><span>{archived ? 'Archived' : 'Saved as you type'}</span></span>}
        />
        <Panel padding="sm" className="flex flex-wrap items-center gap-3">
          <div className="flex gap-1" role="group" aria-label="Edit history">
            <Button variant="ghost" disabled={archived || !editor.canUndo} title="Undo (Ctrl/Cmd+Z)" onMouseDown={(e) => e.preventDefault()} onClick={() => editor.undo()}>Undo</Button>
            <Button variant="ghost" disabled={archived || !editor.canRedo} title="Redo (Ctrl/Cmd+Shift+Z)" onMouseDown={(e) => e.preventDefault()} onClick={() => editor.redo()}>Redo</Button>
          </div>
          <SaveIndicator state={state.saveState} onRetry={() => void editor.save()} />
        </Panel>

        <Banners programId={template.id} editor={editor} archived={archived} rejectedCount={Object.keys(state.rejected).length} />

        <div className="flex min-w-0 flex-wrap items-end justify-between gap-2">
          <Tabs label="Editor view" idPrefix="editor-tab" panelId="editor-panel" value={view}
            options={[{ value: 'grid', label: 'Spreadsheet', icon: <SpreadsheetIcon /> }, { value: 'program', label: 'List View', icon: <SectionIcon /> }, { value: 'session', label: 'Session', icon: <DayIcon /> }]}
            onChange={(next) => setParams((previous) => { const p = new URLSearchParams(previous); p.set('view', next); p.delete('focus'); return p; }, { replace: true })} />
          {view === 'grid' || view === 'session' ? <ZoomControl zoom={zoom.zoom} onChange={zoom.setZoom} /> : null}
        </div>

        <div id="editor-panel" role="tabpanel" aria-labelledby={`editor-tab-${view}`} className="min-w-0" tabIndex={0}>
          {view === 'program' ? <ProgramView readOnly={archived} />
            : view === 'session' ? <div className="grid max-w-2xl gap-3" style={zoom.style}><SessionView readOnly={archived} /></div>
            : <>
              <Panel className="mb-5">
                <section aria-labelledby="grid-program-details" className="min-w-0">
                  <h2 id="grid-program-details" className="mb-3 flex items-center gap-2 text-xl font-semibold"><SectionTitle icon={<ProgramIcon />}>Template details</SectionTitle></h2>
                  <fieldset disabled={archived} className="min-w-0"><ProgramDetailsFields /></fieldset>
                </section>
              </Panel>
              <div style={zoom.style}><GridView readOnly={archived} /></div>
            </>}
        </div>
      </div>
      {blocker.state === 'blocked' ? (
        <Dialog title="Leave with unsaved edits?" description="Some edits are not saved yet. A copy stays on this device and is offered when you come back." onClose={() => blocker.reset()}
          footer={<><Button variant="secondary" onClick={() => blocker.reset()}>Stay</Button><Button variant="danger" onClick={() => blocker.proceed()}>Leave</Button></>}>
          <span />
        </Dialog>
      ) : null}
    </DraftEditorContext.Provider>
  );
}
