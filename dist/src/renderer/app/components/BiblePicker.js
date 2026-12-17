"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.BiblePicker = void 0;
const jsx_runtime_1 = require("react/jsx-runtime");
const react_1 = __importStar(require("react"));
const store_1 = require("../store");
const db_1 = require("../services/db");
const ui_1 = require("./ui");
const scriptureSearch_1 = require("../../../shared/scriptureSearch");
const browserBible_1 = require("../services/browserBible");
const browserMedia_1 = require("../services/browserMedia");
const presentation_1 = require("../../../shared/presentation");
const presentationScenes_1 = require("../../../shared/presentationScenes");
const OutputView_1 = require("./OutputView");
const OT_BOOKS = [
    'Genesis', 'Exodus', 'Leviticus', 'Numbers', 'Deuteronomy',
    'Joshua', 'Judges', 'Ruth', '1 Samuel', '2 Samuel',
    '1 Kings', '2 Kings', '1 Chronicles', '2 Chronicles', 'Ezra',
    'Nehemiah', 'Esther', 'Job', 'Psalms', 'Proverbs',
    'Ecclesiastes', 'Song of Solomon', 'Isaiah', 'Jeremiah', 'Lamentations',
    'Ezekiel', 'Daniel', 'Hosea', 'Joel', 'Amos',
    'Obadiah', 'Jonah', 'Micah', 'Nahum', 'Habakkuk',
    'Zephaniah', 'Haggai', 'Zechariah', 'Malachi'
];
const NT_BOOKS = [
    'Matthew', 'Mark', 'Luke', 'John', 'Acts',
    'Romans', '1 Corinthians', '2 Corinthians', 'Galatians', 'Ephesians',
    'Philippians', 'Colossians', '1 Thessalonians', '2 Thessalonians', '1 Timothy',
    '2 Timothy', 'Titus', 'Philemon', 'Hebrews', 'James',
    '1 Peter', '2 Peter', '1 John', '2 John', '3 John',
    'Jude', 'Revelation'
];
const uniqueTranslations = (items) => {
    const seen = new Set();
    return items.filter((item) => {
        const code = String(item.code || '').trim().toUpperCase();
        if (!code || item.verseCount === 0 || seen.has(code))
            return false;
        seen.add(code);
        return true;
    }).map((item) => ({ ...item, code: String(item.code).trim().toUpperCase() }));
};
const BiblePicker = ({ onQueueScripture, onOpenLiveScripture, onPreviewVerse, onSendVerse }) => {
    const setCurrentSlide = (0, store_1.useStore)((state) => state.setCurrentSlide);
    const setLiveSlide = (0, store_1.useStore)((state) => state.setLiveSlide);
    const liveSlide = (0, store_1.useStore)((state) => state.liveSlide);
    const theme = (0, store_1.useStore)((state) => state.theme);
    const setTheme = (0, store_1.useStore)((state) => state.setTheme);
    const [translations, setTranslations] = (0, react_1.useState)([]);
    const [selectedTranslation, setSelectedTranslation] = (0, react_1.useState)('');
    const [secondTranslation, setSecondTranslation] = (0, react_1.useState)('');
    const [selectedBook, setSelectedBook] = (0, react_1.useState)('Genesis');
    const [selectedChapter, setSelectedChapter] = (0, react_1.useState)(1);
    const [chapters, setChapters] = (0, react_1.useState)([]);
    const [verses, setVerses] = (0, react_1.useState)([]);
    const [secondVerses, setSecondVerses] = (0, react_1.useState)([]);
    const [scriptureCollections, setScriptureCollections] = (0, react_1.useState)([]);
    const [selectedCollectionId, setSelectedCollectionId] = (0, react_1.useState)(null);
    const [scriptureView, setScriptureView] = (0, react_1.useState)('reader');
    const [collectionDraft, setCollectionDraft] = (0, react_1.useState)(null);
    const [savingCollection, setSavingCollection] = (0, react_1.useState)(false);
    const [searchQuery, setSearchQuery] = (0, react_1.useState)('');
    const [searchResults, setSearchResults] = (0, react_1.useState)([]);
    const [importProgress, setImportProgress] = (0, react_1.useState)(null);
    const [onlineSources, setOnlineSources] = (0, react_1.useState)([]);
    const [downloadProgress, setDownloadProgress] = (0, react_1.useState)(null);
    const [downloadingCode, setDownloadingCode] = (0, react_1.useState)(null);
    const [showOnlinePanel, setShowOnlinePanel] = (0, react_1.useState)(false);
    const [isSearching, setIsSearching] = (0, react_1.useState)(false);
    const [dualMode, setDualMode] = (0, react_1.useState)(false);
    const [selectedVerse, setSelectedVerseState] = (0, react_1.useState)(null);
    const [selectedVerses, setSelectedVerses] = (0, react_1.useState)([]);
    const [clickToLive, setClickToLive] = (0, react_1.useState)(() => { try {
        return localStorage.getItem('worship-scripture-click-live') !== 'false';
    }
    catch {
        return true;
    } });
    const [searchCompleted, setSearchCompleted] = (0, react_1.useState)(false);
    const [searchError, setSearchError] = (0, react_1.useState)('');
    const [otExpanded, setOtExpanded] = (0, react_1.useState)(true);
    const [ntExpanded, setNtExpanded] = (0, react_1.useState)(false);
    const [toast, setToast] = (0, react_1.useState)(null);
    const [pendingVerseNumber, setPendingVerseNumber] = (0, react_1.useState)(null);
    const [showThemeEditor, setShowThemeEditor] = (0, react_1.useState)(false);
    const [explorerOpen, setExplorerOpen] = (0, react_1.useState)(true);
    const [inspectorOpen, setInspectorOpen] = (0, react_1.useState)(true);
    const [chaptersOpen, setChaptersOpen] = (0, react_1.useState)(true);
    const chapterRequestRef = react_1.default.useRef(0);
    const verseRequestRef = react_1.default.useRef(0);
    const secondVerseRequestRef = react_1.default.useRef(0);
    const searchRequestRef = react_1.default.useRef(0);
    const searchTimerRef = react_1.default.useRef(null);
    const searchQueryRef = react_1.default.useRef('');
    const selectionAnchor = react_1.default.useRef('');
    const selectedRef = react_1.default.useRef([]);
    selectedRef.current = selectedVerses;
    const setSelectedVerse = (verse) => { setSelectedVerseState(verse); setSelectedVerses(verse ? [verse] : []); if (!verse)
        selectionAnchor.current = ''; };
    const selection = (0, scriptureSearch_1.formatScriptureSelection)(selectedVerses);
    const themeKey = JSON.stringify([theme.bg, theme.color, theme.backgroundImage, theme.backgroundType, theme.gradient, theme.fontSize, theme.fontFamily, theme.fontWeight, theme.fitToCanvas, theme.textAlign, theme.verticalAlign, theme.textBoxWidth, theme.textBoxHeight, theme.textBoxX, theme.textBoxY, theme.opacity, theme.blur]);
    const previousTheme = react_1.default.useRef(themeKey);
    const themeActions = react_1.default.useRef({ preview: (_items) => { }, send: (_items) => { } });
    (0, react_1.useEffect)(() => {
        const changed = previousTheme.current !== themeKey;
        previousTheme.current = themeKey;
        if (!changed || !showThemeEditor || !selectedVerses.length)
            return;
        themeActions.current.preview(selectedVerses);
        if (liveSlide === selection.reference)
            themeActions.current.send(selectedVerses);
    }, [themeKey, showThemeEditor]);
    const visibleVerses = searchQuery.trim() ? searchResults : verses;
    const bookSuggestions = (0, scriptureSearch_1.matchingBibleBooks)(searchQuery);
    const refreshCollections = async (preferredId) => {
        try {
            const result = await window.worship?.bibles?.collections?.list?.();
            const nextCollections = Array.isArray(result) ? result : [];
            setScriptureCollections(nextCollections);
            setSelectedCollectionId((current) => preferredId && nextCollections.some((item) => item.id === preferredId)
                ? preferredId
                : nextCollections.some((item) => item.id === current) ? current : nextCollections[0]?.id ?? null);
            return nextCollections;
        }
        catch (error) {
            console.error('Failed to load scripture collections:', error);
            setToast({ title: 'Could not load collections', detail: error.message });
            return [];
        }
    };
    (0, react_1.useEffect)(() => { void refreshCollections(); }, []);
    const refreshTranslations = async () => {
        const translationsList = await ((0, browserBible_1.bibleApi)()?.listTranslations ? (0, browserBible_1.bibleApi)().listTranslations() : browserBible_1.browserBible.listTranslations());
        const nextTranslations = uniqueTranslations(translationsList || []);
        setTranslations(nextTranslations);
        if (!nextTranslations.length) {
            setSelectedTranslation('');
            setSecondTranslation('');
            return nextTranslations;
        }
        setSelectedTranslation((current) => nextTranslations.some((item) => item.code === current) ? current : nextTranslations[0].code);
        setSecondTranslation((current) => {
            if (nextTranslations.some((item) => item.code === current) && current !== nextTranslations[0].code)
                return current;
            return nextTranslations.find((item) => item.code !== nextTranslations[0].code)?.code || '';
        });
        return nextTranslations;
    };
    // Load translations
    (0, react_1.useEffect)(() => {
        const loadBibleData = async () => {
            try {
                await refreshTranslations();
                const sources = await ((0, browserBible_1.bibleApi)()?.getOnlineSources ? (0, browserBible_1.bibleApi)().getOnlineSources() : browserBible_1.browserBible.getOnlineSources());
                if (sources?.length) {
                    setOnlineSources(sources);
                }
            }
            catch (error) {
                console.error('Failed to load translations:', error);
            }
        };
        loadBibleData();
    }, []);
    // Load chapters when book changes
    (0, react_1.useEffect)(() => {
        if (selectedBook) {
            const translation = translations.find((item) => item.code === selectedTranslation);
            loadChapters(selectedBook, translation?.id);
        }
    }, [selectedBook, selectedTranslation, translations]);
    // Load verses when chapter changes
    (0, react_1.useEffect)(() => {
        if (selectedBook && selectedChapter) {
            loadVerses(selectedBook, selectedChapter, selectedTranslation);
        }
    }, [selectedBook, selectedChapter, selectedTranslation, translations]);
    // Load second translation verses
    (0, react_1.useEffect)(() => {
        if (dualMode && secondTranslation && selectedBook && selectedChapter) {
            loadSecondVerses(selectedBook, selectedChapter, secondTranslation);
        }
        else {
            setSecondVerses([]);
        }
    }, [selectedBook, selectedChapter, secondTranslation, dualMode, translations]);
    (0, react_1.useEffect)(() => {
        if (!translations.length || secondTranslation !== selectedTranslation)
            return;
        const alternate = translations.find((item) => item.code !== selectedTranslation);
        setSecondTranslation(alternate?.code || '');
        setSecondVerses([]);
    }, [selectedTranslation, secondTranslation, translations]);
    (0, react_1.useEffect)(() => {
        setSelectedVerse(null);
        setVerses([]);
        setSecondVerses([]);
        setSearchResults([]);
    }, [selectedTranslation]);
    (0, react_1.useEffect)(() => {
        if (!window.worship?.bibles?.onDownloadProgress)
            return;
        const cleanup = window.worship.bibles.onDownloadProgress((payload) => {
            if (payload.translationCode === downloadingCode) {
                setDownloadProgress(payload.progress);
            }
        });
        return cleanup;
    }, [downloadingCode]);
    (0, react_1.useEffect)(() => {
        if (pendingVerseNumber == null || !verses.length)
            return;
        const verse = verses.find((item) => item.verse === pendingVerseNumber);
        if (verse) {
            handleVerseSelect(verse, undefined, false);
            setPendingVerseNumber(null);
        }
    }, [pendingVerseNumber, verses]);
    (0, react_1.useEffect)(() => {
        const onKeyDown = (event) => {
            if (!visibleVerses.length || event.ctrlKey || event.metaKey || event.altKey)
                return;
            const node = event.target;
            const tag = node?.tagName?.toLowerCase();
            if (tag === 'input' || tag === 'textarea' || tag === 'select' || node?.closest?.('[contenteditable="true"]'))
                return;
            if (tag === 'button' || tag === 'a' || node?.closest?.('button, a'))
                return;
            if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                event.preventDefault();
                const currentIndex = selectedVerse ? visibleVerses.findIndex((item) => (0, scriptureSearch_1.scriptureVerseKey)(withContext(item)) === (0, scriptureSearch_1.scriptureVerseKey)(selectedVerse)) : -1;
                const nextIndex = currentIndex < 0 ? 0 : event.key === 'ArrowDown' ? Math.min(visibleVerses.length - 1, currentIndex + 1) : Math.max(0, currentIndex - 1);
                handleVerseSelect(visibleVerses[nextIndex], { shift: event.shiftKey }, false);
            }
            if (event.key === 'Enter' && selectedVerse) {
                event.preventDefault();
                void sendToProjector();
            }
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [visibleVerses, selectedVerse, selectedVerses, dualMode, secondTranslation, secondVerses, selectedTranslation, clickToLive]);
    const loadChapters = async (book, translationId) => {
        const requestId = chapterRequestRef.current + 1;
        chapterRequestRef.current = requestId;
        try {
            const chaptersList = await ((0, browserBible_1.bibleApi)()?.getChapters ? (0, browserBible_1.bibleApi)().getChapters(book, translationId) : browserBible_1.browserBible.getChapters(book));
            if (requestId !== chapterRequestRef.current)
                return;
            if (chaptersList && chaptersList.length) {
                setChapters(chaptersList);
                setSelectedChapter((current) => chaptersList.includes(current) ? current : chaptersList[0]);
            }
            else {
                setChapters([1]);
                setSelectedChapter(1);
            }
        }
        catch (error) {
            console.error('Failed to load chapters:', error);
            if (requestId !== chapterRequestRef.current)
                return;
            setChapters([1]);
            setSelectedChapter(1);
        }
    };
    const loadVerses = async (book, chapter, translationCode) => {
        const requestId = verseRequestRef.current + 1;
        verseRequestRef.current = requestId;
        try {
            const translation = translations.find((item) => item.code === translationCode);
            const versesList = await ((0, browserBible_1.bibleApi)()?.getVerses ? (0, browserBible_1.bibleApi)().getVerses(book, chapter, translation?.id) : browserBible_1.browserBible.getVerses(book, chapter));
            if (requestId === verseRequestRef.current)
                setVerses(versesList || []);
        }
        catch (error) {
            console.error('Failed to load verses:', error);
            if (requestId === verseRequestRef.current)
                setVerses([]);
        }
    };
    const loadSecondVerses = async (book, chapter, translationCode) => {
        const requestId = secondVerseRequestRef.current + 1;
        secondVerseRequestRef.current = requestId;
        try {
            const translation = translations.find((item) => item.code === translationCode);
            const versesList = await ((0, browserBible_1.bibleApi)()?.getVerses ? (0, browserBible_1.bibleApi)().getVerses(book, chapter, translation?.id) : browserBible_1.browserBible.getVerses(book, chapter));
            if (requestId === secondVerseRequestRef.current)
                setSecondVerses(versesList || []);
        }
        catch (error) {
            console.error('Failed to load second verses:', error);
            if (requestId === secondVerseRequestRef.current)
                setSecondVerses([]);
        }
    };
    const runSearch = async (raw, selectReference = false) => {
        const query = raw.trim();
        const request = ++searchRequestRef.current;
        if (!query) {
            setSearchResults([]);
            setIsSearching(false);
            setSearchCompleted(false);
            setSearchError('');
            return [];
        }
        setIsSearching(true);
        setSearchCompleted(false);
        setSearchError('');
        try {
            const translation = translations.find((item) => item.code === selectedTranslation);
            const parsed = (0, scriptureSearch_1.parseScriptureSearch)(query);
            let results = [];
            if ((0, browserBible_1.bibleApi)()?.search || !window.worship)
                results = await (0, browserBible_1.searchBible)(query, translation?.id);
            else if (parsed?.kind === 'reference') {
                const chapter = await ((0, browserBible_1.bibleApi)()?.getVerses ? (0, browserBible_1.bibleApi)().getVerses(parsed.book, parsed.chapter || 1, translation?.id) : []);
                results = (chapter || []).filter((verse) => !parsed.verses || parsed.verses.includes(Number(verse.verse))).map((verse) => ({ ...verse, book: verse.book || parsed.book, chapter: verse.chapter || parsed.chapter || 1 }));
            }
            else
                results = verses.filter((verse) => query.toLowerCase().split(/\s+/).every((term) => String(verse.text || '').toLowerCase().includes(term)));
            if (request !== searchRequestRef.current || searchQueryRef.current.trim() !== query)
                return [];
            setSearchResults(results || []);
            setSearchCompleted(true);
            if (selectReference && parsed?.kind === 'reference' && parsed.verses?.length && results.length) {
                setSelectedBook(parsed.book);
                setSelectedChapter(parsed.chapter || 1);
                applySelection(results, false);
            }
            return results || [];
        }
        catch (error) {
            if (request === searchRequestRef.current) {
                setSearchResults([]);
                setSearchCompleted(true);
                setSearchError(error.message || 'Search failed');
            }
            return [];
        }
        finally {
            if (request === searchRequestRef.current)
                setIsSearching(false);
        }
    };
    const changeSearch = (value) => {
        if (value.trim() !== searchQueryRef.current.trim())
            setSelectedVerse(null);
        searchQueryRef.current = value;
        searchRequestRef.current++;
        if (searchTimerRef.current)
            clearTimeout(searchTimerRef.current);
        setSearchQuery(value);
        setSearchError('');
        setSearchCompleted(false);
        setSearchResults([]);
        setIsSearching(Boolean(value.trim()));
    };
    const handleSearch = () => {
        if (searchTimerRef.current)
            clearTimeout(searchTimerRef.current);
        void runSearch(searchQueryRef.current, true);
    };
    (0, react_1.useEffect)(() => {
        if (searchTimerRef.current)
            clearTimeout(searchTimerRef.current);
        if (!searchQuery.trim()) {
            searchRequestRef.current++;
            setSearchResults([]);
            setIsSearching(false);
            setSearchCompleted(false);
            return;
        }
        searchTimerRef.current = setTimeout(() => { void runSearch(searchQuery); }, 140);
        return () => { if (searchTimerRef.current)
            clearTimeout(searchTimerRef.current); };
    }, [searchQuery, selectedTranslation, translations]);
    (0, react_1.useEffect)(() => () => { searchRequestRef.current++; if (searchTimerRef.current)
        clearTimeout(searchTimerRef.current); }, []);
    const handleDownloadOnline = async (source) => {
        if (!source)
            return;
        if (source.available === false) {
            setToast({
                title: `${source.code} needs a license`,
                detail: source.license || 'Import an authorized OSIS file or configure a licensed API.'
            });
            return;
        }
        setDownloadingCode(source.code);
        setDownloadProgress(0);
        try {
            const result = await window.worship.bibles.downloadFromUrl({
                code: source.code,
                name: source.name,
                language: source.language,
                url: source.url,
                format: source.format
            });
            if (result.error) {
                setToast({ title: 'Download failed', detail: result.error });
            }
            else {
                setToast({ title: 'Bible downloaded', detail: `${source.name}: ${result.versesCount} verses` });
                await refreshTranslations();
            }
        }
        catch (e) {
            setToast({ title: 'Download failed', detail: e.message });
        }
        finally {
            setDownloadProgress(null);
            setDownloadingCode(null);
        }
    };
    const handleImportOsis = async () => {
        const filePath = await window.worship?.bibles?.openOsisFile?.();
        if (!filePath)
            return;
        const translationCodeToUse = prompt('Enter Bible translation code (e.g. NIV, KJV, ESV):');
        if (!translationCodeToUse || !translationCodeToUse.trim())
            return;
        const code = translationCodeToUse.trim().toUpperCase();
        let cleanup;
        if (window.worship?.bibles?.onImportProgress) {
            cleanup = window.worship.bibles.onImportProgress((payload) => {
                if (payload.translationCode === code) {
                    setImportProgress(payload.progress);
                }
            });
        }
        setImportProgress(0);
        try {
            const result = await window.worship.bibles.importFromOsis(code, 'en', filePath);
            if (result?.error)
                throw new Error(result.error);
            setImportProgress(null);
            setToast({ title: 'Bible import completed', detail: `${code} is ready` });
            await refreshTranslations();
        }
        catch (e) {
            console.error(e);
            setImportProgress(null);
            setToast({ title: 'Bible import failed', detail: e.message });
        }
        finally {
            if (cleanup)
                cleanup();
        }
    };
    const handleImportEasyWorship = async () => {
        const filePath = await window.worship?.bibles?.openEasyWorshipFile?.();
        if (!filePath)
            return;
        const translationCodeToUse = prompt('Enter Bible translation code (e.g. NIV, KJV, ESV):');
        if (!translationCodeToUse || !translationCodeToUse.trim())
            return;
        const code = translationCodeToUse.trim().toUpperCase();
        let cleanup;
        if (window.worship?.bibles?.onImportProgress) {
            cleanup = window.worship.bibles.onImportProgress((payload) => {
                if (payload.translationCode === code) {
                    setImportProgress(payload.progress);
                }
            });
        }
        setImportProgress(0);
        try {
            const result = await window.worship.bibles.importFromEasyWorship(code, 'en', filePath);
            if (result?.error)
                throw new Error(result.error);
            setToast({ title: 'EasyWorship Bible imported', detail: `${code} is ready` });
            await refreshTranslations();
        }
        catch (e) {
            setToast({ title: 'EWB import failed', detail: e.message });
        }
        finally {
            setImportProgress(null);
            if (cleanup)
                cleanup();
        }
    };
    const handleImportXmlPack = async () => {
        const filePaths = await window.worship?.bibles?.openXmlFiles?.();
        if (!filePaths?.length || !window.worship?.bibles?.importXmlFiles)
            return;
        let cleanup;
        if (window.worship?.bibles?.onImportProgress) {
            cleanup = window.worship.bibles.onImportProgress((payload) => {
                if (payload?.progress != null)
                    setImportProgress(Number(payload.progress));
            });
        }
        setImportProgress(0);
        try {
            const results = await window.worship.bibles.importXmlFiles(filePaths);
            const imported = (results || []).filter((result) => result && !result.error && !result.skipped);
            const skipped = (results || []).filter((result) => result?.skipped);
            const failed = (results || []).filter((result) => result?.error);
            await refreshTranslations();
            setToast({
                title: 'Bible translations loaded',
                detail: `${imported.length} imported${skipped.length ? `, ${skipped.length} duplicate${skipped.length === 1 ? '' : 's'} skipped` : ''}${failed.length ? `, ${failed.length} failed` : ''}`,
            });
        }
        catch (error) {
            setToast({ title: 'Bible pack import failed', detail: error.message });
        }
        finally {
            setImportProgress(null);
            cleanup?.();
        }
    };
    const getVerseContext = (verse) => ({ book: verse?.book || selectedBook, chapter: Number(verse?.chapter || selectedChapter) });
    const withContext = (verse) => ({ ...verse, ...getVerseContext(verse), verse: Number(verse.verse) });
    const secondaryFor = (verse) => {
        if (verse.secondaryText)
            return { ...verse, text: verse.secondaryText };
        if (verse.book === selectedBook && verse.chapter === selectedChapter)
            return secondVerses.find((item) => Number(item.verse) === verse.verse);
        return undefined;
    };
    const buildSelectionSlide = (items) => {
        const formatted = (0, scriptureSearch_1.formatScriptureSelection)(items);
        if (!formatted.verses.length)
            return '';
        const lines = [formatted.reference, `${selectedTranslation.toUpperCase() || 'TEXT'}: ${formatted.text}`];
        if (dualMode && secondTranslation && secondTranslation !== selectedTranslation) {
            const secondary = formatted.verses.map((verse) => { const match = secondaryFor(verse); return match ? { ...verse, text: match.text } : null; }).filter((verse) => Boolean(verse));
            if (secondary.length)
                lines.push(`${secondTranslation.toUpperCase()}: ${(0, scriptureSearch_1.formatScriptureSelection)(secondary).text}`);
        }
        return lines.join('\n\n');
    };
    const buildVerseSlide = (verse) => buildSelectionSlide([withContext(verse)]);
    const selectionEndVerse = (items) => {
        if (items.length < 2)
            return undefined;
        const first = items[0];
        return items.every((item, index) => item.book === first.book && item.chapter === first.chapter && item.verse === first.verse + index) ? items[items.length - 1].verse : undefined;
    };
    const previewSelection = (items) => {
        const formatted = (0, scriptureSearch_1.formatScriptureSelection)(items);
        if (!formatted.verses.length)
            return;
        if (onPreviewVerse)
            onPreviewVerse({ ...formatted.verses[0], reference: formatted.reference, endVerse: selectionEndVerse(formatted.verses), text: formatted.text }, selectedTranslation);
        else
            setCurrentSlide(buildSelectionSlide(items));
    };
    const applySelection = (items, live = false) => {
        const formatted = (0, scriptureSearch_1.formatScriptureSelection)(items.map(withContext));
        const next = formatted.verses;
        setSelectedVerses(next);
        setSelectedVerseState(next[0] || null);
        if (next[0])
            selectionAnchor.current = (0, scriptureSearch_1.scriptureVerseKey)(next[0]);
        if (next.length)
            previewSelection(next);
        if (live && clickToLive && next.length)
            void sendVerseToProjector(next);
    };
    const handleVerseSelect = (verse, modifiers = {}, live = true) => {
        const item = withContext(verse);
        const key = (0, scriptureSearch_1.scriptureVerseKey)(item);
        if (item.book)
            setSelectedBook(item.book);
        if (item.chapter)
            setSelectedChapter(item.chapter);
        let next = [item];
        if (modifiers.toggle) {
            const current = selectedRef.current;
            next = current.some((entry) => (0, scriptureSearch_1.scriptureVerseKey)(entry) === key) ? current.filter((entry) => (0, scriptureSearch_1.scriptureVerseKey)(entry) !== key) : [...current, item];
            selectionAnchor.current = key;
        }
        else if (modifiers.shift && selectionAnchor.current) {
            const anchor = visibleVerses.findIndex((entry) => (0, scriptureSearch_1.scriptureVerseKey)(withContext(entry)) === selectionAnchor.current);
            const target = visibleVerses.findIndex((entry) => (0, scriptureSearch_1.scriptureVerseKey)(withContext(entry)) === key);
            if (anchor >= 0 && target >= 0)
                next = visibleVerses.slice(Math.min(anchor, target), Math.max(anchor, target) + 1).map(withContext);
        }
        else
            selectionAnchor.current = key;
        const formatted = (0, scriptureSearch_1.formatScriptureSelection)(next);
        setSelectedVerses(formatted.verses);
        setSelectedVerseState(item);
        if (!next.length) {
            setSelectedVerseState(null);
            return;
        }
        previewSelection(formatted.verses);
        if (live && clickToLive)
            void sendVerseToProjector(formatted.verses);
    };
    const sendVerseToProjector = async (input) => {
        const items = Array.isArray(input) ? input : input ? [withContext(input)] : selectedVerses;
        const formatted = (0, scriptureSearch_1.formatScriptureSelection)(items);
        if (!formatted.verses.length)
            return;
        const first = formatted.verses[0];
        const slideText = buildSelectionSlide(formatted.verses);
        if (onSendVerse) {
            const secondary = dualMode && secondTranslation && secondTranslation !== selectedTranslation ? formatted.verses.map((verse) => { const match = secondaryFor(verse); return match ? { ...verse, text: match.text } : null; }).filter((verse) => Boolean(verse)) : [];
            const text = secondary.length ? `${selectedTranslation.toUpperCase()}: ${formatted.text}\n\n${secondTranslation.toUpperCase()}: ${(0, scriptureSearch_1.formatScriptureSelection)(secondary).text}` : formatted.text;
            const result = onSendVerse({ ...first, reference: formatted.reference, endVerse: selectionEndVerse(formatted.verses), text }, secondary.length ? `${selectedTranslation} / ${secondTranslation}` : selectedTranslation);
            if (result === false) {
                setToast({ title: 'Presentation paused', detail: 'Resume before sending scripture live' });
                return;
            }
            setToast({ title: formatted.verses.length > 1 ? 'Passage sent live' : 'Verse sent live', detail: `${formatted.reference} · ${selectedTranslation.toUpperCase()}` });
            return;
        }
        setCurrentSlide(slideText);
        setLiveSlide(slideText);
        let outputIds = [1, 2];
        try {
            const windows = await window?.worship?.outputs?.list?.();
            if (Array.isArray(windows) && windows.length)
                outputIds = windows.map((item) => Number(item.id)).filter(Boolean);
        }
        catch { /* fallback */ }
        outputIds.forEach((id) => window?.worship?.outputs?.setState?.(id, { slideTitle: slideText }));
        setToast({ title: formatted.verses.length > 1 ? 'Passage sent live' : 'Verse sent live', detail: `${formatted.reference} · ${selectedTranslation.toUpperCase()}` });
    };
    themeActions.current = { preview: previewSelection, send: (items) => { void sendVerseToProjector(items); } };
    const chooseBackground = async () => {
        try {
            if (window.worship?.dialog?.openFiles) {
                const paths = await window.worship.dialog.openFiles({ title: 'Choose Scripture Background', filters: [{ name: 'Images and videos', extensions: ['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'avif', 'mp4', 'webm', 'mov', 'm4v'] }] });
                if (paths?.[0])
                    setTheme({ ...theme, backgroundImage: paths[0], backgroundType: (0, presentation_1.presentationMediaType)(paths[0]), gradient: '' });
            }
            else {
                const files = await (0, browserMedia_1.pickBrowserMedia)();
                if (!files.length)
                    return;
                const [asset] = await browserMedia_1.browserMedia.importFiles(files.slice(0, 1));
                if (asset)
                    setTheme({ ...theme, backgroundImage: asset.path, backgroundType: asset.type, gradient: '' });
            }
        }
        catch (error) {
            setToast({ title: 'Could not attach background', detail: String(error) });
        }
    };
    const sendToProjector = async () => { await sendVerseToProjector(selectedVerses); };
    const handleVerseDoubleClick = (verse) => { if (!selectedVerses.length)
        handleVerseSelect(verse, {}, false); void sendVerseToProjector(selectedVerses.length ? selectedVerses : [withContext(verse)]); };
    const addToSchedule = async () => {
        if (!selectedVerses.length)
            return;
        try {
            const formatted = (0, scriptureSearch_1.formatScriptureSelection)(selectedVerses);
            const content = buildSelectionSlide(selectedVerses);
            if (onQueueScripture)
                await onQueueScripture({ title: formatted.reference, text: content, reference: formatted.reference, translation: selectedTranslation });
            else {
                await db_1.dbService.schedule.addItem('scripture', content);
                store_1.useStore.setState({ schedule: await db_1.dbService.schedule.getItems() });
            }
            setToast({ title: 'Added to schedule', detail: formatted.reference });
        }
        catch (error) {
            console.error('Failed to add to schedule:', error);
        }
    };
    const formatVerseForSharing = (verse) => {
        const formatted = (0, scriptureSearch_1.formatScriptureSelection)(selectedVerses.length ? selectedVerses : [withContext(verse)]);
        const primary = formatted.verses[0]?.translation || selectedTranslation;
        const secondary = dualMode && secondTranslation && secondTranslation !== selectedTranslation
            ? formatted.verses.map((item) => { const match = secondaryFor(item); return match ? { ...item, text: match.text } : null; }).filter((item) => Boolean(item))
            : [];
        const text = `"${formatted.text}" — ${formatted.reference} (${primary.toUpperCase()})`;
        return { reference: formatted.reference, text: secondary.length ? `${text}\n\n"${(0, scriptureSearch_1.formatScriptureSelection)(secondary).text}" — ${formatted.reference} (${secondTranslation.toUpperCase()})` : text };
    };
    const writeClipboard = async (text) => {
        if (window.worship?.clipboard?.writeText)
            await window.worship.clipboard.writeText(text);
        else if (navigator.clipboard?.writeText)
            await navigator.clipboard.writeText(text);
        else
            throw new Error('Clipboard unavailable');
    };
    const copyVerse = async () => {
        if (!selectedVerse)
            return;
        const { reference, text } = formatVerseForSharing(selectedVerse);
        try {
            await writeClipboard(text);
            setToast({ title: 'Copied to clipboard', detail: reference });
        }
        catch (error) {
            console.error('Failed to copy verse:', error);
            setToast({ title: 'Copy failed', detail: 'Could not access clipboard' });
        }
    };
    const shareVerse = async () => {
        if (!selectedVerse)
            return;
        const { reference, text } = formatVerseForSharing(selectedVerse);
        try {
            if (navigator.share) {
                await navigator.share({ title: reference, text });
                setToast({ title: 'Shared', detail: reference });
            }
            else {
                await writeClipboard(text);
                setToast({ title: 'Copied to clipboard', detail: 'Share text copied — paste to share' });
            }
        }
        catch (error) {
            // Dismissing the native share sheet is not a failure worth reporting.
            if (error?.name === 'AbortError')
                return;
            console.error('Failed to share verse:', error);
            setToast({ title: 'Share failed', detail: 'Could not share this verse' });
        }
    };
    const collectionItemFromVerse = (verse, context = getVerseContext(verse)) => {
        const sameLoadedChapter = context.book === selectedBook && context.chapter === selectedChapter;
        const secondary = dualMode && sameLoadedChapter ? secondVerses.find((item) => item.verse === verse.verse) : undefined;
        const secondaryTranslation = String(verse.secondaryTranslation || (secondary ? secondTranslation : '')).toUpperCase();
        return {
            book: context.book,
            chapter: context.chapter,
            verse: Number(verse.verse),
            translation: String(verse.translation || selectedTranslation).toUpperCase(),
            text: String(verse.text || ''),
            secondaryTranslation,
            secondaryText: String(verse.secondaryText || secondary?.text || ''),
        };
    };
    const formatCollectionItem = (item) => {
        const lines = [`${item.book} ${item.chapter}:${item.verse}`, `${item.translation}: ${item.text}`];
        if (item.secondaryTranslation && item.secondaryText)
            lines.push(`${item.secondaryTranslation}: ${item.secondaryText}`);
        return lines.join('\n\n');
    };
    const saveVersesToCollection = async (items) => {
        if (!selectedCollectionId) {
            setScriptureView('collections');
            setToast({ title: 'Choose a collection', detail: 'Create or select a collection, then save passages from the Reader.' });
            return;
        }
        try {
            const result = await window.worship.bibles.collections.addItems(selectedCollectionId, items);
            await refreshCollections(selectedCollectionId);
            setToast({ title: 'Passages saved', detail: `${result?.added ?? items.length} verse${items.length === 1 ? '' : 's'} added to ${scriptureCollections.find((item) => item.id === selectedCollectionId)?.name || 'the collection'}.` });
        }
        catch (error) {
            setToast({ title: 'Could not save passages', detail: error.message });
        }
    };
    const saveSelectedVerseToCollection = async () => {
        if (!selectedVerses.length)
            return;
        await saveVersesToCollection(selectedVerses.map((verse) => collectionItemFromVerse(verse)));
    };
    const saveChapterToCollection = async () => {
        if (!verses.length) {
            setToast({ title: 'No chapter loaded', detail: 'Select a book and chapter before saving it to a collection.' });
            return;
        }
        await saveVersesToCollection(verses.map((verse) => collectionItemFromVerse(verse, { book: selectedBook, chapter: selectedChapter })));
    };
    const saveCollectionDraft = async (event) => {
        event.preventDefault();
        if (!collectionDraft?.name.trim())
            return;
        setSavingCollection(true);
        try {
            const saved = collectionDraft.id
                ? await window.worship.bibles.collections.rename(collectionDraft.id, collectionDraft.name.trim())
                : await window.worship.bibles.collections.create(collectionDraft.name.trim());
            setCollectionDraft(null);
            setScriptureView('collections');
            await refreshCollections(saved.id);
            setToast({ title: collectionDraft.id ? 'Collection renamed' : 'Collection created', detail: saved.name });
        }
        catch (error) {
            setToast({ title: 'Could not save collection', detail: error.message });
        }
        finally {
            setSavingCollection(false);
        }
    };
    const deleteCollection = async (collection) => {
        if (!window.confirm(`Delete “${collection.name}” and its saved passages?`))
            return;
        try {
            await window.worship.bibles.collections.delete(collection.id);
            await refreshCollections();
            setToast({ title: 'Collection deleted', detail: collection.name });
        }
        catch (error) {
            setToast({ title: 'Could not delete collection', detail: error.message });
        }
    };
    const removeCollectionItem = async (item) => {
        try {
            await window.worship.bibles.collections.removeItem(item.id);
            await refreshCollections(item.collectionId);
        }
        catch (error) {
            setToast({ title: 'Could not remove passage', detail: error.message });
        }
    };
    const openCollectionItem = (item) => {
        setScriptureView('reader');
        changeSearch('');
        setSelectedBook(item.book);
        setSelectedChapter(item.chapter);
        if (translations.some((translation) => translation.code === item.translation)) {
            setSelectedVerse(null);
            setSelectedTranslation(item.translation);
            setPendingVerseNumber(item.verse);
        }
        else {
            setPendingVerseNumber(null);
            setSelectedVerse({ book: item.book, chapter: item.chapter, verse: item.verse, translation: item.translation, text: item.text, secondaryTranslation: item.secondaryTranslation, secondaryText: item.secondaryText });
            setToast({ title: 'Saved passage opened from snapshot', detail: `${item.translation} is not installed; the collection’s saved text is still available.` });
        }
    };
    const queueCollectionItem = async (item, refreshLegacySchedule = true) => {
        const reference = `${item.book} ${item.chapter}:${item.verse}`;
        const text = formatCollectionItem(item);
        if (onQueueScripture)
            await onQueueScripture({ title: reference, text, reference, translation: item.translation });
        else {
            await db_1.dbService.schedule.addItem('scripture', text);
            if (refreshLegacySchedule)
                store_1.useStore.setState({ schedule: await db_1.dbService.schedule.getItems() });
        }
    };
    const queueCollection = async (collection) => {
        if (!collection.items.length) {
            setToast({ title: 'Collection is empty', detail: 'Save one or more verses before queueing this collection.' });
            return;
        }
        try {
            for (const item of collection.items)
                await queueCollectionItem(item, false);
            if (!onQueueScripture)
                store_1.useStore.setState({ schedule: await db_1.dbService.schedule.getItems() });
            setToast({ title: 'Collection queued', detail: `${collection.items.length} verse${collection.items.length === 1 ? '' : 's'} · ${collection.name}` });
        }
        catch (error) {
            setToast({ title: 'Could not queue collection', detail: error.message });
        }
    };
    const wordCount = selectedVerses.reduce((count, verse) => count + String(verse.text || '').split(/\s+/).filter(Boolean).length, 0);
    return ((0, jsx_runtime_1.jsxs)("div", { className: `workspace-grid workspace-scripture ${!explorerOpen ? 'explorer-collapsed' : ''} ${!inspectorOpen ? 'inspector-collapsed' : ''}`, children: [(0, jsx_runtime_1.jsxs)("aside", { className: "panel explorer-panel", children: [(0, jsx_runtime_1.jsx)("button", { className: "panel-collapse", "aria-expanded": explorerOpen, onClick: () => setExplorerOpen(!explorerOpen), children: explorerOpen ? 'Collapse books' : 'Show books' }), explorerOpen && (0, jsx_runtime_1.jsxs)(jsx_runtime_1.Fragment, { children: [(0, jsx_runtime_1.jsxs)("details", { className: "bible-import-details", children: [(0, jsx_runtime_1.jsx)("summary", { children: "Import and download Bibles" }), (0, jsx_runtime_1.jsxs)("div", { className: "bible-pack-card", children: [(0, jsx_runtime_1.jsxs)("div", { className: "bible-pack-heading", children: [(0, jsx_runtime_1.jsxs)("div", { children: [(0, jsx_runtime_1.jsx)("span", { className: "panel-eyebrow", children: "TRANSLATION PACK" }), (0, jsx_runtime_1.jsx)("strong", { children: "English Bible XML" })] }), (0, jsx_runtime_1.jsx)(ui_1.AppIcon, { name: "globe", size: 16 })] }), (0, jsx_runtime_1.jsx)("p", { children: "Import multiple numbered Bible XML files at once. Translation codes are detected automatically and duplicate versions are skipped." }), (0, jsx_runtime_1.jsxs)("button", { className: "live-button full", onClick: handleImportXmlPack, disabled: importProgress !== null, children: [(0, jsx_runtime_1.jsx)(ui_1.AppIcon, { name: "upload", size: 14 }), " ", importProgress !== null ? `Loading XML (${importProgress}%)` : 'Load Bible XML set'] }), (0, jsx_runtime_1.jsx)("small", { className: "bible-pack-codes", children: "TPT \u00B7 NIV \u00B7 GW \u00B7 GNT \u00B7 EASY \u00B7 AMPC \u00B7 AMP \u00B7 TLB \u00B7 NLT" })] }), (0, jsx_runtime_1.jsxs)("div", { className: "import-osis-row", children: [(0, jsx_runtime_1.jsxs)("button", { className: "live-button full", onClick: handleImportOsis, disabled: importProgress !== null, children: [(0, jsx_runtime_1.jsx)(ui_1.AppIcon, { name: "upload", size: 14 }), " ", importProgress !== null ? `Importing (${importProgress}%)` : 'Import OSIS Bible'] }), importProgress !== null && ((0, jsx_runtime_1.jsx)("div", { style: { width: '100%', height: 6, backgroundColor: '#334155', borderRadius: 3, marginTop: 6, overflow: 'hidden' }, children: (0, jsx_runtime_1.jsx)("div", { style: { width: `${importProgress}%`, height: '100%', backgroundColor: '#3b82f6', transition: 'width 0.2s ease-in-out' } }) }))] }), (0, jsx_runtime_1.jsx)("div", { className: "import-osis-row", style: { marginTop: 6 }, children: (0, jsx_runtime_1.jsxs)("button", { className: "soft-button full", onClick: handleImportEasyWorship, disabled: importProgress !== null, children: [(0, jsx_runtime_1.jsx)(ui_1.AppIcon, { name: "upload", size: 14 }), " Import EasyWorship EWB"] }) }), onOpenLiveScripture && (0, jsx_runtime_1.jsx)("div", { className: "import-osis-row", style: { marginTop: 6 }, children: (0, jsx_runtime_1.jsxs)("button", { className: "soft-button full", onClick: onOpenLiveScripture, children: [(0, jsx_runtime_1.jsx)(ui_1.AppIcon, { name: "mic", size: 14 }), " Open Live Scripture"] }) }), (0, jsx_runtime_1.jsx)("div", { className: "import-osis-row", style: { marginTop: 6 }, children: (0, jsx_runtime_1.jsxs)("button", { className: "soft-button full", onClick: () => setShowOnlinePanel(!showOnlinePanel), children: [(0, jsx_runtime_1.jsx)(ui_1.AppIcon, { name: "globe", size: 14 }), " ", showOnlinePanel ? 'Hide Online Bibles' : 'Download Bible Online'] }) }), showOnlinePanel && ((0, jsx_runtime_1.jsxs)("div", { className: "online-bibles-panel", children: [downloadProgress !== null && downloadingCode && ((0, jsx_runtime_1.jsxs)("div", { style: { marginBottom: 8 }, children: [(0, jsx_runtime_1.jsxs)("small", { style: { color: 'var(--text-muted)' }, children: ["Downloading ", downloadingCode, "... (", downloadProgress, "%)"] }), (0, jsx_runtime_1.jsx)("div", { style: { width: '100%', height: 6, backgroundColor: '#334155', borderRadius: 3, marginTop: 4, overflow: 'hidden' }, children: (0, jsx_runtime_1.jsx)("div", { style: { width: `${downloadProgress}%`, height: '100%', backgroundColor: '#22c55e', transition: 'width 0.2s ease-in-out' } }) })] })), (0, jsx_runtime_1.jsx)("div", { className: "online-sources-list", children: onlineSources.length === 0 ? ((0, jsx_runtime_1.jsx)("div", { style: { padding: 8, color: 'var(--text-muted)', fontSize: '0.75rem' }, children: "No online sources available." })) : (onlineSources.map((source, idx) => {
                                                    const isInstalled = translations.some(t => t.code === source.code);
                                                    const isDownloading = downloadingCode === source.code;
                                                    return ((0, jsx_runtime_1.jsxs)("div", { className: `online-source-row ${source.available === false ? 'restricted' : ''}`, children: [(0, jsx_runtime_1.jsxs)("div", { className: "online-source-info", children: [(0, jsx_runtime_1.jsx)("strong", { children: source.name }), (0, jsx_runtime_1.jsxs)("small", { children: [source.code, " \u00B7 ", source.language, " \u00B7 ", source.license || 'Direct download'] })] }), isInstalled ? ((0, jsx_runtime_1.jsx)("span", { className: "installed-badge", children: "Installed" })) : source.available === false ? ((0, jsx_runtime_1.jsx)("button", { className: "soft-button", onClick: () => handleDownloadOnline(source), title: source.infoUrl || source.url, children: "Source" })) : ((0, jsx_runtime_1.jsx)("button", { className: "soft-button", disabled: isDownloading, onClick: () => handleDownloadOnline(source), children: isDownloading ? `${downloadProgress}%` : 'Download' }))] }, idx));
                                                })) })] }))] }), (0, jsx_runtime_1.jsxs)("div", { className: "explorer-section-header", onClick: () => setOtExpanded(!otExpanded), children: [(0, jsx_runtime_1.jsx)("span", { className: `chevron ${otExpanded ? 'open' : ''}`, children: "\u25B6" }), "Old Testament"] }), otExpanded && ((0, jsx_runtime_1.jsx)("div", { className: "book-list", children: OT_BOOKS.map(book => ((0, jsx_runtime_1.jsx)("button", { className: `book-item ${selectedBook === book ? 'active' : ''}`, onClick: () => { setSelectedBook(book); setSelectedChapter(1); setSelectedVerse(null); changeSearch(''); }, children: book }, book))) })), (0, jsx_runtime_1.jsxs)("div", { className: "explorer-section-header", onClick: () => setNtExpanded(!ntExpanded), children: [(0, jsx_runtime_1.jsx)("span", { className: `chevron ${ntExpanded ? 'open' : ''}`, children: "\u25B6" }), "New Testament"] }), ntExpanded && ((0, jsx_runtime_1.jsx)("div", { className: "book-list", children: NT_BOOKS.map(book => ((0, jsx_runtime_1.jsx)("button", { className: `book-item ${selectedBook === book ? 'active' : ''}`, onClick: () => { setSelectedBook(book); setSelectedChapter(1); setSelectedVerse(null); changeSearch(''); }, children: book }, book))) }))] })] }), (0, jsx_runtime_1.jsxs)("section", { className: "panel scripture-content-panel", children: [(0, jsx_runtime_1.jsxs)("div", { className: "scripture-view-tabs", role: "tablist", "aria-label": "Scripture workspace", children: [(0, jsx_runtime_1.jsx)("button", { className: scriptureView === 'reader' ? 'active' : '', role: "tab", "aria-selected": scriptureView === 'reader', onClick: () => setScriptureView('reader'), children: "Reader" }), (0, jsx_runtime_1.jsxs)("button", { className: scriptureView === 'collections' ? 'active' : '', role: "tab", "aria-selected": scriptureView === 'collections', onClick: () => setScriptureView('collections'), children: ["Collections ", (0, jsx_runtime_1.jsx)("span", { children: scriptureCollections.length })] })] }), scriptureView === 'collections' ? (0, jsx_runtime_1.jsxs)("div", { className: "scripture-collections-pane", children: [(0, jsx_runtime_1.jsxs)("div", { className: "scripture-collections-heading", children: [(0, jsx_runtime_1.jsxs)("div", { children: [(0, jsx_runtime_1.jsx)("span", { className: "panel-eyebrow", children: "SAVED PASSAGES" }), (0, jsx_runtime_1.jsx)("h2", { children: "Scripture Collections" }), (0, jsx_runtime_1.jsx)("p", { children: "Keep verse snapshots together and queue them as a set." })] }), !collectionDraft && (0, jsx_runtime_1.jsxs)("button", { className: "live-button", onClick: () => setCollectionDraft({ name: '' }), children: [(0, jsx_runtime_1.jsx)(ui_1.AppIcon, { name: "plus", size: 14 }), " New collection"] })] }), collectionDraft && (0, jsx_runtime_1.jsxs)("form", { className: "scripture-collection-form", onSubmit: (event) => { void saveCollectionDraft(event); }, children: [(0, jsx_runtime_1.jsxs)("label", { className: "scene-field", children: [(0, jsx_runtime_1.jsx)("span", { children: collectionDraft.id ? 'Rename collection' : 'Collection name' }), (0, jsx_runtime_1.jsx)("input", { autoFocus: true, maxLength: 120, value: collectionDraft.name, onChange: (event) => setCollectionDraft({ ...collectionDraft, name: event.target.value }), placeholder: "e.g. Easter readings" })] }), (0, jsx_runtime_1.jsx)("button", { className: "live-button", type: "submit", disabled: savingCollection || !collectionDraft.name.trim(), children: savingCollection ? 'Saving…' : collectionDraft.id ? 'Save name' : 'Create collection' }), (0, jsx_runtime_1.jsx)("button", { className: "soft-button", type: "button", disabled: savingCollection, onClick: () => setCollectionDraft(null), children: "Cancel" })] }), !scriptureCollections.length ? (0, jsx_runtime_1.jsxs)("div", { className: "scripture-collections-empty", children: [(0, jsx_runtime_1.jsx)("strong", { children: "No collections yet" }), (0, jsx_runtime_1.jsx)("span", { children: "Create a collection, then save a verse or an entire chapter from Reader." })] }) : (0, jsx_runtime_1.jsx)("div", { className: "scripture-collection-list", children: scriptureCollections.map((collection) => (0, jsx_runtime_1.jsxs)("article", { className: `scripture-collection-card ${selectedCollectionId === collection.id ? 'active' : ''}`, children: [(0, jsx_runtime_1.jsxs)("div", { className: "scripture-collection-card-heading", children: [(0, jsx_runtime_1.jsxs)("button", { className: "scripture-collection-select", onClick: () => setSelectedCollectionId(collection.id), children: [(0, jsx_runtime_1.jsx)("strong", { children: collection.name }), (0, jsx_runtime_1.jsxs)("small", { children: [collection.items.length, " saved verse", collection.items.length === 1 ? '' : 's'] })] }), (0, jsx_runtime_1.jsxs)("div", { className: "scripture-collection-actions", children: [(0, jsx_runtime_1.jsx)("button", { className: "text-button", title: "Rename collection", onClick: () => setCollectionDraft({ id: collection.id, name: collection.name }), children: "Rename" }), (0, jsx_runtime_1.jsx)("button", { className: "text-button danger", title: "Delete collection", onClick: () => { void deleteCollection(collection); }, children: "Delete" })] })] }), selectedCollectionId === collection.id && (0, jsx_runtime_1.jsxs)(jsx_runtime_1.Fragment, { children: [(0, jsx_runtime_1.jsx)("div", { className: "scripture-collection-toolbar", children: (0, jsx_runtime_1.jsxs)("button", { className: "soft-button", disabled: !collection.items.length, onClick: () => { void queueCollection(collection); }, children: [(0, jsx_runtime_1.jsx)(ui_1.AppIcon, { name: "queue", size: 13 }), " Queue collection"] }) }), !collection.items.length ? (0, jsx_runtime_1.jsx)("div", { className: "scripture-collection-empty-items", children: "This collection is empty. Use Reader to save a verse or a chapter." }) : (0, jsx_runtime_1.jsx)("div", { className: "scripture-collection-items", children: collection.items.map((item) => (0, jsx_runtime_1.jsxs)("div", { className: "scripture-collection-verse", children: [(0, jsx_runtime_1.jsxs)("button", { className: "scripture-collection-verse-content", onClick: () => openCollectionItem(item), title: "Open this verse in Reader", children: [(0, jsx_runtime_1.jsxs)("strong", { children: [item.book, " ", item.chapter, ":", item.verse] }), (0, jsx_runtime_1.jsxs)("small", { children: [item.translation, item.secondaryTranslation ? ` + ${item.secondaryTranslation}` : ''] }), (0, jsx_runtime_1.jsx)("span", { children: item.text }), item.secondaryText && (0, jsx_runtime_1.jsx)("span", { className: "scripture-collection-secondary", children: item.secondaryText })] }), (0, jsx_runtime_1.jsxs)("div", { className: "scripture-collection-verse-actions", children: [(0, jsx_runtime_1.jsx)("button", { className: "text-button", onClick: () => { void queueCollectionItem(item).catch((error) => setToast({ title: 'Could not queue passage', detail: error.message })); }, children: "Queue" }), (0, jsx_runtime_1.jsx)("button", { className: "text-button danger", onClick: () => { void removeCollectionItem(item); }, children: "Remove" })] })] }, item.id)) })] })] }, collection.id)) })] }) : (0, jsx_runtime_1.jsxs)(jsx_runtime_1.Fragment, { children: [(0, jsx_runtime_1.jsxs)("div", { className: "scripture-search-bar", children: [(0, jsx_runtime_1.jsx)("span", { className: "search-icon", children: (0, jsx_runtime_1.jsx)(ui_1.AppIcon, { name: "search", size: 16 }) }), (0, jsx_runtime_1.jsx)("input", { className: "scripture-search-input", value: searchQuery, onChange: (e) => changeSearch(e.target.value), onKeyDown: (e) => { if (e.key === 'Enter') {
                                            e.preventDefault();
                                            handleSearch();
                                        } if (e.key === 'Escape')
                                            changeSearch(''); }, placeholder: `${selectedBook} 1:1 · Search verses or references`, "aria-label": "Search verses or references" }), searchQuery && (0, jsx_runtime_1.jsx)("button", { className: "text-button", "aria-label": "Clear verse search", onClick: () => changeSearch(''), children: "\u00D7" }), (0, jsx_runtime_1.jsxs)("select", { className: "translation-selector", value: selectedTranslation, onChange: (e) => {
                                            setSelectedTranslation(e.target.value);
                                            setSelectedVerse(null);
                                            setVerses([]);
                                            setSecondVerses([]);
                                            setSearchResults([]);
                                        }, "aria-label": "Bible translation", children: [!translations.length && (0, jsx_runtime_1.jsx)("option", { value: "", children: "No versions loaded" }), translations.map(t => (0, jsx_runtime_1.jsxs)("option", { value: t.code, children: [t.code.toUpperCase(), " \u00B7 ", t.name] }, t.code))] }), (0, jsx_runtime_1.jsxs)("label", { style: { display: 'flex', alignItems: 'center', gap: 4, fontSize: '0.72rem', color: 'var(--text-muted)', cursor: 'pointer' }, children: [(0, jsx_runtime_1.jsx)("input", { type: "checkbox", checked: dualMode, onChange: (e) => setDualMode(e.target.checked), style: { borderRadius: 4 } }), "Dual"] }), dualMode && ((0, jsx_runtime_1.jsx)("select", { className: "translation-selector", value: secondTranslation, onChange: (e) => {
                                            setSecondTranslation(e.target.value);
                                            setSecondVerses([]);
                                        }, "aria-label": "Second Bible translation", children: translations.filter((item) => item.code !== selectedTranslation).map(t => (0, jsx_runtime_1.jsxs)("option", { value: t.code, children: [t.code.toUpperCase(), " \u00B7 ", t.name] }, t.code)) }))] }), (0, jsx_runtime_1.jsxs)("div", { className: "scripture-reader-actions", children: [(0, jsx_runtime_1.jsxs)("label", { children: ["Save to", (0, jsx_runtime_1.jsxs)("select", { className: "translation-selector", value: selectedCollectionId ?? '', onChange: (event) => setSelectedCollectionId(event.target.value ? Number(event.target.value) : null), "aria-label": "Save passages to collection", children: [(0, jsx_runtime_1.jsx)("option", { value: "", children: "Choose a collection" }), scriptureCollections.map((collection) => (0, jsx_runtime_1.jsx)("option", { value: collection.id, children: collection.name }, collection.id))] })] }), (0, jsx_runtime_1.jsx)("button", { className: "soft-button", disabled: !selectedVerses.length || !selectedCollectionId, onClick: () => { void saveSelectedVerseToCollection(); }, children: selectedVerses.length > 1 ? 'Save selected' : 'Save verse' }), (0, jsx_runtime_1.jsx)("button", { className: "soft-button", disabled: !verses.length || !selectedCollectionId, onClick: () => { void saveChapterToCollection(); }, children: "Save chapter" }), (0, jsx_runtime_1.jsx)("button", { className: "text-button", onClick: () => { setCollectionDraft({ name: '' }); setScriptureView('collections'); }, children: "New collection" }), (0, jsx_runtime_1.jsxs)("label", { className: "scripture-click-live", children: [(0, jsx_runtime_1.jsx)("input", { type: "checkbox", checked: clickToLive, onChange: (event) => { setClickToLive(event.target.checked); try {
                                                    localStorage.setItem('worship-scripture-click-live', String(event.target.checked));
                                                }
                                                catch { /* storage may be unavailable */ } } }), " Send live on click"] })] }), searchQuery.trim() && (0, jsx_runtime_1.jsx)("div", { className: "scripture-search-status", role: "status", "aria-live": "polite", children: isSearching ? 'Searching verses…' : searchError ? `Search failed: ${searchError}` : searchCompleted ? `${searchResults.length} verse${searchResults.length === 1 ? '' : 's'} found${searchResults.length === 100 ? ' (showing first 100)' : ''}` : '' }), searchQuery.trim() && bookSuggestions.length > 1 && (0, jsx_runtime_1.jsx)("div", { className: "scripture-book-suggestions", "aria-label": "Matching books", children: bookSuggestions.map((book) => (0, jsx_runtime_1.jsx)("button", { className: "soft-button", onClick: () => { setSelectedBook(book); setSelectedChapter(1); setSelectedVerse(null); changeSearch(''); }, children: book }, book)) }), selectedVerses.length > 0 && (0, jsx_runtime_1.jsxs)("div", { className: "scripture-selection-toolbar", children: [(0, jsx_runtime_1.jsxs)("span", { "aria-live": "polite", children: [selectedVerses.length, " verse", selectedVerses.length === 1 ? '' : 's', " selected"] }), (0, jsx_runtime_1.jsx)("button", { className: "soft-button", disabled: !visibleVerses.length, onClick: () => { const items = visibleVerses.map(withContext); setSelectedVerses(items); setSelectedVerseState(items[0] || null); previewSelection(items); }, children: "Select all visible" }), (0, jsx_runtime_1.jsx)("button", { className: "text-button", onClick: () => setSelectedVerse(null), children: "Clear selection" }), (0, jsx_runtime_1.jsxs)("button", { className: "soft-button", onClick: () => { void copyVerse(); }, children: [(0, jsx_runtime_1.jsx)(ui_1.AppIcon, { name: "copy", size: 13 }), " Copy selected"] }), (0, jsx_runtime_1.jsxs)("button", { className: "soft-button", onClick: () => { void sendToProjector(); }, children: [(0, jsx_runtime_1.jsx)(ui_1.AppIcon, { name: "send", size: 13 }), " Send selected"] })] }), (0, jsx_runtime_1.jsx)("h2", { className: "scripture-book-title", children: selectedBook }), (0, jsx_runtime_1.jsxs)("button", { className: "panel-collapse chapter-collapse", "aria-expanded": chaptersOpen, onClick: () => setChaptersOpen(!chaptersOpen), children: [chaptersOpen ? 'Hide chapters' : 'Show chapters', " \u00B7 Chapter ", selectedChapter] }), chaptersOpen && (0, jsx_runtime_1.jsx)("div", { className: "chapter-chip-grid", "aria-label": "Bible chapters", children: chapters.map(ch => ((0, jsx_runtime_1.jsx)("button", { className: `chapter-chip ${selectedChapter === ch ? 'active' : ''}`, onClick: () => { setSelectedChapter(ch); setSelectedVerse(null); changeSearch(''); }, children: ch }, ch))) }), (0, jsx_runtime_1.jsxs)("div", { className: "verse-reader", role: "listbox", "aria-label": "Bible verses", "aria-multiselectable": "true", children: [verses.length > 0 && !searchQuery.trim() && (0, jsx_runtime_1.jsxs)("div", { className: "verse-chapter-label", children: [(0, jsx_runtime_1.jsxs)("span", { className: "verse-chapter-pill", children: ["Chapter ", selectedChapter] }), (0, jsx_runtime_1.jsx)("span", { className: "verse-chapter-pill", children: selectedTranslation.toUpperCase() })] }), visibleVerses.length > 0 ? visibleVerses.map((verse, index) => {
                                        const item = withContext(verse);
                                        const key = (0, scriptureSearch_1.scriptureVerseKey)(item);
                                        const isSelected = selectedVerses.some((entry) => (0, scriptureSearch_1.scriptureVerseKey)(entry) === key);
                                        return (0, jsx_runtime_1.jsxs)("div", { className: `verse-row ${isSelected ? 'selected' : ''}`, role: "option", "aria-selected": isSelected, tabIndex: 0, onClick: (event) => handleVerseSelect(item, { toggle: event.ctrlKey || event.metaKey, shift: event.shiftKey }), onDoubleClick: () => handleVerseDoubleClick(item), onKeyDown: (event) => { if (event.key === 'Enter' || event.key === ' ') {
                                                event.preventDefault();
                                                event.stopPropagation();
                                                handleVerseSelect(item, { toggle: event.key === ' ' || event.ctrlKey || event.metaKey, shift: event.shiftKey });
                                            } }, title: "Click to show live \u00B7 Ctrl/\u2318 to toggle \u00B7 Shift for a range", children: [(0, jsx_runtime_1.jsx)("input", { className: "verse-selection-checkbox", type: "checkbox", checked: isSelected, "aria-label": `Select verse ${item.book} ${item.chapter}:${item.verse}`, onClick: (event) => event.stopPropagation(), onChange: () => handleVerseSelect(item, { toggle: true }) }), (0, jsx_runtime_1.jsx)("span", { className: "verse-number", children: item.verse }), (0, jsx_runtime_1.jsxs)("div", { className: "verse-row-body", children: [searchQuery.trim() && (0, jsx_runtime_1.jsxs)("div", { className: "verse-result-reference", children: [item.book, " ", item.chapter, ":", item.verse] }), (0, jsx_runtime_1.jsx)("div", { className: "verse-text", children: item.text }), dualMode && secondVerses.length > 0 && secondaryFor(item)?.text && (0, jsx_runtime_1.jsx)("div", { className: "verse-text-secondary", children: secondaryFor(item)?.text })] }), (0, jsx_runtime_1.jsx)("div", { className: "verse-row-hotkeys", children: isSelected ? (0, jsx_runtime_1.jsxs)("button", { className: "soft-button", "aria-label": `Send ${item.book} ${item.chapter}:${item.verse} live`, onClick: (event) => { event.stopPropagation(); void sendToProjector(); }, children: [(0, jsx_runtime_1.jsx)(ui_1.AppIcon, { name: "send", size: 13 }), " Live"] }) : (0, jsx_runtime_1.jsxs)("button", { className: "soft-button", "aria-label": `Next after verse ${item.verse}`, onClick: (event) => { event.stopPropagation(); if (index + 1 < visibleVerses.length)
                                                            handleVerseSelect(visibleVerses[index + 1], {}, false); }, children: [(0, jsx_runtime_1.jsx)(ui_1.AppIcon, { name: "chevron", size: 13 }), " Next"] }) })] }, key);
                                    }) : searchQuery.trim() && !isSearching ? (0, jsx_runtime_1.jsxs)("div", { className: "scripture-empty", children: [(0, jsx_runtime_1.jsx)(ui_1.AppIcon, { name: "search", size: 30 }), (0, jsx_runtime_1.jsx)("strong", { children: searchError ? 'Could not search verses' : 'No matching verses' }), (0, jsx_runtime_1.jsx)("span", { children: searchError || 'Try another word, phrase, or reference such as John 3:16.' })] }) : !searchQuery.trim() ? (0, jsx_runtime_1.jsxs)("div", { className: "scripture-empty", children: [(0, jsx_runtime_1.jsx)(ui_1.AppIcon, { name: "scripture", size: 30 }), (0, jsx_runtime_1.jsx)("strong", { children: "Select a book and chapter to view verses" }), (0, jsx_runtime_1.jsx)("span", { children: "Or search for a reference or verse text." })] }) : null] })] })] }), (0, jsx_runtime_1.jsxs)("aside", { className: "panel scripture-inspector", children: [(0, jsx_runtime_1.jsx)("button", { className: "panel-collapse", "aria-expanded": inspectorOpen, onClick: () => setInspectorOpen(!inspectorOpen), children: inspectorOpen ? 'Collapse inspector' : 'Show inspector' }), inspectorOpen && (0, jsx_runtime_1.jsxs)(jsx_runtime_1.Fragment, { children: [(0, jsx_runtime_1.jsxs)("div", { className: "inspector-header", children: [(0, jsx_runtime_1.jsx)("h3", { className: "inspector-title", children: "Inspector" }), liveSlide && liveSlide.includes(selectedBook) && ((0, jsx_runtime_1.jsxs)("div", { className: "inspector-live-pill", children: [(0, jsx_runtime_1.jsx)("span", { className: "dot" }), " LIVE NOW"] }))] }), selectedVerse ? ((0, jsx_runtime_1.jsxs)(jsx_runtime_1.Fragment, { children: [(0, jsx_runtime_1.jsxs)("div", { className: "verse-card", children: [(0, jsx_runtime_1.jsx)("div", { className: "verse-card-label", children: "Currently Selected" }), (0, jsx_runtime_1.jsx)("div", { className: "verse-card-ref", children: selection.reference || `${selectedBook} ${selectedChapter}:${selectedVerse.verse}` }), (0, jsx_runtime_1.jsxs)("div", { className: "verse-card-text", children: ["\"", selection.text || selectedVerse.text, "\""] })] }), (0, jsx_runtime_1.jsxs)("div", { className: "inspector-actions", children: [(0, jsx_runtime_1.jsxs)("div", { className: "inspector-button-row", children: [(0, jsx_runtime_1.jsxs)("button", { className: "ghost-button", onClick: copyVerse, children: [(0, jsx_runtime_1.jsx)(ui_1.AppIcon, { name: "copy", size: 14 }), " Copy"] }), (0, jsx_runtime_1.jsxs)("button", { className: "ghost-button", onClick: shareVerse, children: [(0, jsx_runtime_1.jsx)(ui_1.AppIcon, { name: "share", size: 14 }), " Share"] }), (0, jsx_runtime_1.jsxs)("button", { className: `ghost-button ${showThemeEditor ? 'active' : ''}`, onClick: () => setShowThemeEditor((open) => !open), children: [(0, jsx_runtime_1.jsx)(ui_1.AppIcon, { name: "palette", size: 14 }), " Edit Theme"] })] }), showThemeEditor && ((0, jsx_runtime_1.jsxs)("div", { className: "scripture-theme-editor", children: [(0, jsx_runtime_1.jsxs)("label", { children: ["Font Size (", theme.fontSize, ")"] }), (0, jsx_runtime_1.jsxs)("label", { children: [(0, jsx_runtime_1.jsx)("input", { type: "checkbox", checked: theme.fitToCanvas !== false, onChange: (event) => setTheme({ ...theme, fitToCanvas: event.target.checked }) }), " Fit text to canvas"] }), (0, jsx_runtime_1.jsx)("input", { type: "range", "aria-label": "Verse font size", min: 24, max: 90, value: theme.fontSize, onChange: (event) => setTheme({ ...theme, fontSize: Number(event.target.value) }) }), (0, jsx_runtime_1.jsxs)("label", { children: ["Font family", (0, jsx_runtime_1.jsx)("select", { className: "input", "aria-label": "Verse font family", value: theme.fontFamily || 'Manrope', onChange: (event) => setTheme({ ...theme, fontFamily: event.target.value }), children: ['Manrope', 'Inter', 'Segoe UI', 'Arial', 'Georgia', 'Times New Roman', 'Verdana'].map((font) => (0, jsx_runtime_1.jsx)("option", { children: font }, font)) })] }), (0, jsx_runtime_1.jsxs)("div", { className: "scripture-theme-colors", children: [(0, jsx_runtime_1.jsxs)("label", { children: ["Text ", (0, jsx_runtime_1.jsx)("input", { type: "color", value: theme.color, onChange: (event) => setTheme({ ...theme, color: event.target.value }) })] }), (0, jsx_runtime_1.jsxs)("label", { children: ["Background ", (0, jsx_runtime_1.jsx)("input", { type: "color", value: theme.bg, onChange: (event) => setTheme({ ...theme, bg: event.target.value }) })] })] }), (0, jsx_runtime_1.jsx)("div", { className: "scripture-theme-colors", children: (0, jsx_runtime_1.jsxs)("label", { children: ["Align", (0, jsx_runtime_1.jsxs)("select", { "aria-label": "Verse text alignment", className: "input", value: theme.textAlign || 'center', onChange: (event) => setTheme({ ...theme, textAlign: event.target.value }), children: [(0, jsx_runtime_1.jsx)("option", { value: "left", children: "Left" }), (0, jsx_runtime_1.jsx)("option", { value: "center", children: "Center" }), (0, jsx_runtime_1.jsx)("option", { value: "right", children: "Right" })] })] }) }), (0, jsx_runtime_1.jsxs)("label", { children: ["Vertical Position", (0, jsx_runtime_1.jsxs)("select", { className: "input", "aria-label": "Verse vertical position", value: theme.verticalAlign || 'center', onChange: (event) => setTheme({ ...theme, verticalAlign: event.target.value, textBoxY: undefined }), children: [(0, jsx_runtime_1.jsx)("option", { value: "top", children: "Top Half" }), (0, jsx_runtime_1.jsx)("option", { value: "center", children: "Center" }), (0, jsx_runtime_1.jsx)("option", { value: "bottom", children: "Bottom Half" })] })] }), (0, jsx_runtime_1.jsxs)("label", { children: ["Content Width \u00B7 ", theme.textBoxWidth ?? 90, "%", (0, jsx_runtime_1.jsx)("input", { type: "range", "aria-label": "Verse content width", min: 40, max: 100, value: theme.textBoxWidth ?? 90, onChange: (event) => setTheme({ ...theme, textBoxWidth: Number(event.target.value) }) })] }), (0, jsx_runtime_1.jsxs)("label", { children: ["Content Height \u00B7 ", theme.textBoxHeight ?? 70, "%", (0, jsx_runtime_1.jsx)("input", { type: "range", "aria-label": "Verse content height", min: 25, max: 100, value: theme.textBoxHeight ?? 70, onChange: (event) => setTheme({ ...theme, textBoxHeight: Number(event.target.value) }) })] }), (0, jsx_runtime_1.jsxs)("div", { className: "scripture-theme-colors", children: [(0, jsx_runtime_1.jsxs)("label", { children: ["Horizontal offset", (0, jsx_runtime_1.jsx)("input", { type: "range", "aria-label": "Verse horizontal offset", min: 0, max: 100 - (theme.textBoxWidth ?? 90), value: theme.textBoxX ?? (100 - (theme.textBoxWidth ?? 90)) / 2, onChange: (event) => setTheme({ ...theme, textBoxX: Number(event.target.value) }) })] }), (0, jsx_runtime_1.jsxs)("label", { children: ["Vertical offset", (0, jsx_runtime_1.jsx)("input", { type: "range", "aria-label": "Verse vertical offset", min: 0, max: 100 - (theme.textBoxHeight ?? 70), value: theme.textBoxY ?? (theme.verticalAlign === 'top' ? 6 : theme.verticalAlign === 'bottom' ? 94 - (theme.textBoxHeight ?? 70) : (100 - (theme.textBoxHeight ?? 70)) / 2), onChange: (event) => setTheme({ ...theme, textBoxY: Number(event.target.value) }) })] })] }), (0, jsx_runtime_1.jsx)("button", { className: "text-button", onClick: () => setTheme({ ...theme, textBoxX: undefined, textBoxY: undefined }), children: "Reset offsets" }), (0, jsx_runtime_1.jsxs)("label", { children: ["Background media path", (0, jsx_runtime_1.jsx)("input", { className: "input", "aria-label": "Verse background path", value: theme.backgroundImage?.startsWith('data:') ? 'Imported browser media' : theme.backgroundImage || '', readOnly: theme.backgroundImage?.startsWith('data:'), placeholder: "File path or HTTPS URL", onChange: (event) => setTheme({ ...theme, backgroundImage: event.target.value, backgroundType: (0, presentation_1.presentationMediaType)(event.target.value), gradient: '' }) })] }), (0, jsx_runtime_1.jsxs)("div", { className: "scripture-theme-colors", children: [(0, jsx_runtime_1.jsx)("button", { className: "soft-button", onClick: () => { void chooseBackground(); }, children: "Choose image or video" }), (0, jsx_runtime_1.jsx)("button", { className: "text-button", onClick: () => setTheme({ ...theme, backgroundImage: '', backgroundType: undefined }), children: "Remove background" })] }), (0, jsx_runtime_1.jsx)("small", { children: "Theme changes apply immediately to the selected verse, including when it is already live." })] })), (0, jsx_runtime_1.jsxs)("button", { className: "send-projector-btn", onClick: sendToProjector, children: [(0, jsx_runtime_1.jsx)(ui_1.AppIcon, { name: "send", size: 15 }), " ", selectedVerses.length > 1 ? 'Send passage to projector' : 'Send to Projector'] }), (0, jsx_runtime_1.jsxs)("button", { className: "ghost-button", onClick: addToSchedule, children: [(0, jsx_runtime_1.jsx)(ui_1.AppIcon, { name: "queue", size: 15 }), " Add to Schedule"] })] }), (0, jsx_runtime_1.jsxs)("div", { className: "inspector-meta-grid", children: [(0, jsx_runtime_1.jsxs)("div", { className: "meta-card", children: [(0, jsx_runtime_1.jsx)("div", { className: "meta-card-label", children: "Word Count" }), (0, jsx_runtime_1.jsx)("div", { className: "meta-card-value", children: wordCount })] }), (0, jsx_runtime_1.jsxs)("div", { className: "meta-card", children: [(0, jsx_runtime_1.jsx)("div", { className: "meta-card-label", children: "Style" }), (0, jsx_runtime_1.jsx)("div", { className: "meta-card-value", children: "Lyric Bold" })] }), (0, jsx_runtime_1.jsxs)("div", { className: "meta-card", children: [(0, jsx_runtime_1.jsx)("div", { className: "meta-card-label", children: "Motion" }), (0, jsx_runtime_1.jsx)("div", { className: "meta-card-value", children: "Static" })] }), (0, jsx_runtime_1.jsxs)("div", { className: "meta-card", children: [(0, jsx_runtime_1.jsx)("div", { className: "meta-card-label", children: "Translation" }), (0, jsx_runtime_1.jsx)("div", { className: "meta-card-value", children: selectedTranslation.toUpperCase() })] })] }), (0, jsx_runtime_1.jsxs)("div", { className: "projection-preview", "aria-label": "Scripture projection preview", children: [(0, jsx_runtime_1.jsx)(OutputView_1.SceneRenderer, { scene: (0, presentationScenes_1.createGeneratedTextScene)({ projectId: 0, cueId: 0, title: selection.reference, text: selection.text || selectedVerse.text, theme: theme, order: 1, kind: 'scripture', reference: `${selection.reference} · ${selectedTranslation}`, slideIndex: 1 }) }), (0, jsx_runtime_1.jsxs)("span", { className: "preview-label", children: ["Preview", dualMode && secondTranslation ? ' · Dual' : ''] })] })] })) : ((0, jsx_runtime_1.jsxs)("div", { style: { padding: 24, textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.82rem' }, children: [(0, jsx_runtime_1.jsx)("div", { style: { fontSize: '2rem', marginBottom: 8 }, children: "\uD83D\uDCD6" }), "Select a verse to see details and send to projector"] }))] }), toast && ((0, jsx_runtime_1.jsx)("div", { style: { padding: '8px 14px 14px' }, children: (0, jsx_runtime_1.jsxs)("div", { className: "ui-inline-notice", children: [(0, jsx_runtime_1.jsx)("strong", { children: toast.title }), toast.detail ? (0, jsx_runtime_1.jsx)("small", { children: toast.detail }) : null] }) }))] })] }));
};
exports.BiblePicker = BiblePicker;
