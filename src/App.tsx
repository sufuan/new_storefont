import { useState, useEffect, useCallback } from 'react';
import { createInitialStoreConfig } from './data/businessTypes';
import {
  DRAFT_STORAGE_KEY,
  applyTemplateSwitch,
  createHistory,
  deserializeStoreConfig,
  pushHistory,
  redoHistory,
  serializeStoreConfig,
  undoHistory,
} from './utils/storeConfigEngine';
import type {
  ActiveBusinessTypeId,
  InspectorTarget,
  Language,
  PageId,
  SectionId,
  SelectedElementTarget,
  StoreConfig,
  ViewportMode,
} from './types/store';
import { OnboardingScreen } from './components/OnboardingScreen';
import { TopBar } from './components/TopBar';
import { LeftSidebar } from './components/LeftSidebar';
import { RightPanel } from './components/RightPanel';
import { StorefrontPreview } from './components/StorefrontPreview';
import { DomainSettingsView } from './components/DomainSettingsView';
import { VisitWebsiteModal } from './components/VisitWebsiteModal';
import { AiDesignAssistant } from './components/AiDesignAssistant';

function readSavedDraft(): StoreConfig | null {
  try {
    return deserializeStoreConfig(window.localStorage.getItem(DRAFT_STORAGE_KEY));
  } catch {
    return null;
  }
}

export default function App() {
  const [savedDraft] = useState<StoreConfig | null>(() => readSavedDraft());
  const [started, setStarted] = useState<boolean>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('autostart') === '1';
  });

  const [history, setHistory] = useState(() =>
    createHistory<StoreConfig>(savedDraft ?? createInitialStoreConfig('fashion'))
  );

  const [uiLanguage, setUiLanguage] = useState<Language>(
    () => history.present.storeLanguage
  );
  const [viewport, setViewport] = useState<ViewportMode>('desktop');
  const [target, setTarget] = useState<InspectorTarget>({
    kind: 'section',
    sectionId: 'intro',
  });
  const [selectedElement, setSelectedElement] = useState<SelectedElementTarget | null>(null);
  const [aiPanelOpen, setAiPanelOpen] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const [visitModalOpen, setVisitModalOpen] = useState(false);
  const [draftSavedFeedback, setDraftSavedFeedback] = useState(false);
  const [publishedFeedback, setPublishedFeedback] = useState(false);

  const storeConfig = history.present;

  const commitConfig = useCallback((updater: (prev: StoreConfig) => StoreConfig) => {
    setHistory((prev) => {
      const next = updater(prev.present);
      return pushHistory(prev, next);
    });
  }, []);

  const handleUndo = useCallback(() => {
    setHistory((prev) => undoHistory(prev));
  }, []);

  const handleRedo = useCallback(() => {
    setHistory((prev) => redoHistory(prev));
  }, []);

  // Keyboard shortcuts for Undo / Redo (Ctrl+Z / Ctrl+Y)
  useEffect(() => {
    if (!started) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        e.preventDefault();
        handleUndo();
      } else if (
        (e.ctrlKey || e.metaKey) &&
        (e.key.toLowerCase() === 'y' || (e.shiftKey && e.key.toLowerCase() === 'z'))
      ) {
        e.preventDefault();
        handleRedo();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [started, handleUndo, handleRedo]);

  // Auto-save draft silently to localStorage whenever storeConfig updates
  useEffect(() => {
    if (!started) return;
    try {
      window.localStorage.setItem(DRAFT_STORAGE_KEY, serializeStoreConfig(storeConfig));
    } catch {
      // Ignore storage quota errors cleanly
    }
  }, [started, storeConfig]);

  const handleSelectBusinessType = (businessType: ActiveBusinessTypeId) => {
    const fresh = createInitialStoreConfig(businessType);
    fresh.storeLanguage = uiLanguage;
    setHistory(createHistory(fresh));
    setTarget({ kind: 'section', sectionId: 'intro' });
    setViewport('desktop');
    setStarted(true);
  };

  const handleResumeDraft = () => {
    if (savedDraft) {
      setHistory(createHistory(savedDraft));
      setUiLanguage(savedDraft.storeLanguage);
    }
    setTarget({ kind: 'section', sectionId: 'intro' });
    setStarted(true);
  };

  const handleChangeLanguage = (lang: Language) => {
    setUiLanguage(lang);
    if (started) {
      commitConfig((prev) => ({ ...prev, storeLanguage: lang }));
    }
  };

  const handleSaveDraft = () => {
    try {
      window.localStorage.setItem(DRAFT_STORAGE_KEY, serializeStoreConfig(storeConfig));
    } catch {
      // ignore
    }
    setDraftSavedFeedback(true);
    window.setTimeout(() => setDraftSavedFeedback(false), 1800);
  };

  const handlePublishChanges = () => {
    const now = new Date().toISOString();
    commitConfig((prev) => ({
      ...prev,
      publishedAt: now,
      domain: { ...prev.domain, visible: true },
    }));
    setPublishedFeedback(true);
    window.setTimeout(() => setPublishedFeedback(false), 2000);
  };

  const handleSwitchTemplate = (sectionId: SectionId, templateId: string) => {
    commitConfig((prev) => applyTemplateSwitch(prev, { sectionId, template: templateId }).config);
  };

  const handleSelectPageFromPreview = (pageId: PageId | null) => {
    setSelectedElement(null);
    if (pageId) {
      setTarget({ kind: 'page', pageId });
    } else {
      setTarget({ kind: 'section', sectionId: 'intro' });
    }
  };

  const handleSelectElementFromPreview = (elTarget: SelectedElementTarget) => {
    setSelectedElement(elTarget);
    setTarget({ kind: 'section', sectionId: elTarget.sectionId });
  };

  const handleOpenAiForTarget = (elTarget: SelectedElementTarget) => {
    setSelectedElement(elTarget);
    setTarget({ kind: 'section', sectionId: elTarget.sectionId });
    setAiPanelOpen(true);
  };

  if (!started) {
    return (
      <OnboardingScreen
        uiLanguage={uiLanguage}
        onChangeLanguage={handleChangeLanguage}
        onSelectBusinessType={handleSelectBusinessType}
        hasSavedDraft={Boolean(savedDraft)}
        savedDraftType={savedDraft?.businessType}
        onResumeDraft={handleResumeDraft}
      />
    );
  }

  return (
    <div className="h-screen w-screen overflow-hidden flex flex-col bg-slate-100">
      <TopBar
        storeName={storeConfig.header.logoText[uiLanguage]}
        businessType={storeConfig.businessType}
        canUndo={history.past.length > 0}
        canRedo={history.future.length > 0}
        onUndo={handleUndo}
        onRedo={handleRedo}
        viewport={viewport}
        onChangeViewport={setViewport}
        onRefreshPreview={() => setRefreshKey((k) => k + 1)}
        onVisitWebsite={() => setVisitModalOpen(true)}
        onSaveDraft={handleSaveDraft}
        draftSavedFeedback={draftSavedFeedback}
        uiLanguage={uiLanguage}
        onChangeLanguage={handleChangeLanguage}
        onSwitchBusinessType={() => setStarted(false)}
        onResetStore={() => handleSelectBusinessType(storeConfig.businessType)}
      />

      <div className="flex-1 flex overflow-hidden min-h-0">
        <LeftSidebar
          config={storeConfig}
          target={target}
          onSelectTarget={(nextTarget) => {
            setTarget(nextTarget);
            if (nextTarget.kind !== 'section') {
              setSelectedElement(null);
            } else if (selectedElement?.sectionId !== nextTarget.sectionId) {
              setSelectedElement(null);
            }
          }}
          uiLanguage={uiLanguage}
        />

        <main className="flex-1 min-w-0 overflow-hidden">
          {target.kind === 'domain' ? (
            <DomainSettingsView
              config={storeConfig}
              uiLanguage={uiLanguage}
              onUpdateDomain={(patch) =>
                commitConfig((prev) => ({
                  ...prev,
                  domain: { ...prev.domain, ...patch },
                }))
              }
              onVisitWebsite={() => setVisitModalOpen(true)}
            />
          ) : (
            <StorefrontPreview
              config={storeConfig}
              viewport={viewport}
              selectedSectionId={target.kind === 'section' ? target.sectionId : null}
              selectedElement={selectedElement}
              activePageId={target.kind === 'page' ? target.pageId : null}
              onSelectSection={(sectionId) => setTarget({ kind: 'section', sectionId })}
              onSelectElement={handleSelectElementFromPreview}
              onOpenAiForTarget={handleOpenAiForTarget}
              onSelectPage={handleSelectPageFromPreview}
              refreshKey={refreshKey}
            />
          )}
        </main>

        <RightPanel
          config={storeConfig}
          target={target}
          uiLanguage={uiLanguage}
          onUpdateConfig={commitConfig}
          onSwitchTemplate={handleSwitchTemplate}
          onPublishChanges={handlePublishChanges}
          publishedFeedback={publishedFeedback}
        />
      </div>

      <AiDesignAssistant
        config={storeConfig}
        uiLanguage={uiLanguage}
        open={aiPanelOpen}
        onOpenChange={setAiPanelOpen}
        activeTarget={selectedElement}
        onClearTarget={() => setSelectedElement(null)}
        onApplyAiConfig={(nextConfig) => commitConfig(() => nextConfig)}
        onUndoToSnapshot={(snapshot) => commitConfig(() => snapshot)}
      />

      {visitModalOpen && (
        <VisitWebsiteModal
          config={storeConfig}
          uiLanguage={uiLanguage}
          onClose={() => setVisitModalOpen(false)}
        />
      )}
    </div>
  );
}
