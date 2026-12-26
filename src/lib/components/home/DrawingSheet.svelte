<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import { SvelteMap } from 'svelte/reactivity';
	import MemberAvatar from '#lib/components/MemberAvatar.svelte';
	import ReplayPlayer from './drawing/ReplayPlayer.svelte';
	import PromptBanner from './drawing/PromptBanner.svelte';
	import ChallengeBanner from './drawing/ChallengeBanner.svelte';
	import { visibleChallenges, type Challenge } from '#lib/domain/drawing-challenges.js';
	import {
		nextPromptMemory,
		parsePromptMemory,
		type PromptMemory
	} from '#lib/domain/drawing-prompts.js';
	import { hasStarter } from '#lib/domain/drawing-starter-names.js';
	import Button from '#lib/components/ui/Button.svelte';
	import {
		FIT,
		clampView,
		isFit,
		pinch,
		toScreen,
		viewCss,
		type View
	} from '#lib/domain/drawing-zoom.js';
	import {
		pageFit,
		pageLabel,
		pageLineWidth,
		pagePaths,
		type PageId
	} from '#lib/domain/drawing-pages.js';
	import {
		isSavedDrawing,
		loadFrames,
		savedBackground,
		savedPage,
		savedPhoto,
		savedWiggle,
		serializeDrawing
	} from '#lib/domain/drawing-save.js';
	import { WIGGLE_FPS, WIGGLE_VARIANTS, wiggleItems } from '#lib/domain/drawing-wiggle.js';
	import {
		ALL_VISIBLE,
		LAYER_LABELS,
		layersFor,
		revealForDrawing,
		toggleLayer,
		type Layer,
		type LayerVisibility
	} from '#lib/domain/drawing-layers.js';
	import { dashPattern, type LineStyle } from '#lib/domain/drawing-dash.js';
	import { containRect, photoSize, photoUrl } from '#lib/domain/drawing-photo.js';
	import {
		centeredKaleidoscope,
		centeredMirror,
		mirrorGuides,
		mirrorLabel,
		mirrorPoints,
		nextMirror,
		type MirrorCount
	} from '#lib/domain/drawing-mirror.js';
	import RulerOverlay from './drawing/RulerOverlay.svelte';
	import ProtractorOverlay from './drawing/ProtractorOverlay.svelte';
	import {
		aimAngle,
		clampProtractor,
		defaultProtractor,
		nearCenter,
		pointOnRay,
		CENTER_SNAP_DISTANCE,
		type Protractor
	} from '#lib/domain/drawing-protractor.js';
	import {
		clampRuler,
		defaultRuler,
		nearEdge,
		projectOnEdge,
		SNAP_DISTANCE,
		type Edge,
		type Ruler
	} from '#lib/domain/drawing-ruler.js';
	import {
		kaleidoscopeGuides,
		kaleidoscopeLabel,
		nextKaleidoscope,
		type KaleidoscopeCount
	} from '#lib/domain/drawing-kaleidoscope.js';
	import {
		addBlank,
		canAdd,
		canDelete,
		duplicate,
		moveCurrent,
		newFlipbook,
		fromFrames,
		frameItems,
		onionItems,
		removeCurrent,
		select as selectFrame,
		store as storeFrame,
		type Flipbook
	} from '#lib/domain/drawing-flipbook.js';
	import { fpsOf, frameAt, nextSpeed, type PlaySpeed } from '#lib/domain/drawing-flipbook-play.js';
	import FlipbookStrip from './drawing/FlipbookStrip.svelte';
	import { compositePixel, pixelAt, rgbCss, type Rgba } from '#lib/domain/drawing-eyedropper.js';
	import EyedropperPreview from '#lib/components/home/drawing/EyedropperPreview.svelte';
	import { FILL_GAP_CSS, isFill, makeFill, type FillItem } from '#lib/domain/drawing-fill.js';
	import {
		PATTERN_CELL_CSS,
		isPatternId,
		patternTile,
		type FillStyle,
		type PatternId
	} from '#lib/domain/drawing-pattern.js';
	import { DEFAULT_GRADIENT_END, gradientStops } from '#lib/domain/drawing-gradient.js';
	import FillStylePicker from './drawing/FillStylePicker.svelte';
	import TextEditor from '#lib/components/home/drawing/TextEditor.svelte';
	import TextPanel from '#lib/components/home/drawing/TextPanel.svelte';
	import {
		TEXT_SIZE_PX,
		cleanText,
		isText,
		makeText,
		moveText,
		relayoutText,
		resizeText,
		restyleText,
		rotateText,
		textAt,
		textCorners,
		textFont,
		textHandles,
		textLines,
		textOrigin,
		hitText,
		TEXT_LINE_HEIGHT,
		type TextItem,
		type TextSize
	} from '#lib/domain/drawing-text.js';
	import {
		KEEP_CHIP_MS,
		loadSnapPref,
		saveSnapPref,
		snapStroke
	} from '#lib/domain/drawing-snap.js';
	import {
		createSmoother,
		loadSmoothPref,
		saveSmoothPref,
		type Smoother
	} from '#lib/domain/drawing-smooth.js';
	import {
		clampPoint,
		handlePoints,
		hitBody,
		moveShape,
		resizeShape,
		restyleShape,
		rotateShape,
		rotationOf,
		selectionCorners,
		shapeCenter,
		type Pt,
		type ShapeStyle
	} from '#lib/domain/drawing-edit.js';
	import {
		SHAPE_LABELS,
		SHAPE_MIN_DRAG,
		isShape,
		placement,
		shapeParts,
		shapeWidth,
		type DrawItem,
		type DrawPoint,
		type PathCmd,
		type Shape,
		type ShapeKind,
		HIGHLIGHTER_ALPHA,
		isInkToken,
		pushRecent,
		type BrushSize,
		type InkColor,
		createPalmGuard,
		dataUrlBytes,
		fitWithin,
		isBlank,
		smoothWidth,
		strokeWidth,
		type DrawTool,
		type Stroke
	} from '#lib/domain/drawing.js';
	import {
		canRedo,
		canUndo,
		clearAll,
		emptyHistory,
		isFreshBoard,
		record,
		recordAdd,
		redoStep,
		undoStep as historyUndo,
		type Board,
		type Entry,
		type History
	} from '#lib/domain/drawing-history.js';
	import {
		BRUSH_TOOLS,
		BRUSHES,
		isAlphaTool,
		isBrushTool,
		newSeed
	} from '#lib/domain/drawing-brushes.js';
	import {
		lengthAt,
		paintBrushSegment,
		paintGlitter,
		paintWash
	} from '#lib/components/home/drawing/brush-paint.js';
	import { isMemberColor, type MemberColor } from '#lib/domain/member-colors.js';
	import { PALETTE, isTranslucent } from '#lib/domain/drawing-colors.js';
	import PagePicker from './drawing/PagePicker.svelte';
	import GuidePicker from './drawing/GuidePicker.svelte';
	import GuideBar from './drawing/GuideBar.svelte';
	import {
		GUIDE_LABELS,
		guideLayers,
		isLastStep,
		nextStep,
		prevStep,
		stepLabel,
		type GuideId
	} from '#lib/domain/drawing-guide.js';
	import PhotoPicker from './drawing/PhotoPicker.svelte';
	import DrawingBrowser from './drawing/DrawingBrowser.svelte';
	import ArtBook from './drawing/ArtBook.svelte';
	import ShapePicker from './drawing/ShapePicker.svelte';
	import LineStylePicker from './drawing/LineStylePicker.svelte';
	import ColorSizePanel from './drawing/ColorSizePanel.svelte';
	import ToolRail from './drawing/ToolRail.svelte';
	import {
		copyOffset,
		copyStrokes,
		frameOf,
		inBox,
		inkBounds,
		isLoop,
		moveBy,
		resizeHandle,
		resizeTo,
		selectInside,
		transformStrokes,
		type Box
	} from '#lib/domain/drawing-lasso.js';
	import {
		MOTIONS,
		PHASE_STEP,
		groupCentres,
		hasMotion,
		isAnimated,
		motionAt,
		setMotion,
		stopMotion,
		stripMotion,
		type MotionKind
	} from '#lib/domain/drawing-animate.js';
	import { RAIL_TOOLS, type RailSection, type RailTool } from './drawing/rail-tools.js';
	import { toolBtn as btn } from './drawing/tool-btn.js';
	import type { PhotoRow, SavedRow } from './drawing/rows.js';
	import LiveShare from './drawing/LiveShare.svelte';
	import LiveChips from './drawing/LiveChips.svelte';
	import GuessGame from './drawing/GuessGame.svelte';
	import MonsterBar from './drawing/MonsterBar.svelte';
	import MonsterOverlay from './drawing/MonsterOverlay.svelte';
	import {
		clampToBand,
		inBand,
		isDrawing,
		nextPlayer,
		reveal as revealMonster,
		startMonster,
		type MonsterGame,
		type MonsterTurns
	} from '#lib/domain/drawing-monster.js';
	import { NOTE_IMAGE_MAX_BYTES, NOTE_WIGGLE_MAX_BYTES } from '#lib/domain/notes.js';
	import { parseStarInfo, starHint, type StarInfo } from '#lib/domain/drawing-stars.js';
	import { printDrawingAsSticker } from '#lib/domain/drawing-sticker.js';

	interface Member {
		id: string;
		name: string;
		color: string;
		avatar: string | null;
	}
	interface Props {
		people: Member[];
		stickersConfigured?: boolean;
		onpost: (authorId: string, image: string, frames?: string[]) => void;
		onclose: () => void;
		liveJoin?: string;
	}
	let { people, stickersConfigured = false, onpost, onclose, liveJoin }: Props = $props();

	/** Choose an ink: leaves the eraser, keeps a highlighter, and closes the color grid. */
	function pick(c: InkColor) {
		color = c;
		restyle({ color: c });
		if (tool === 'eraser') tool = 'pen';
		picking = false;
	}
	const pickShape = (k: ShapeKind | null) => {
		commit();
		shapeKind = k;
		if (k) {
			bucket = false;
			textMode = false;
		}
		if (k && tool !== 'pen') tool = 'pen';
		if (k) dropper = false;
		shapePicking = false;
	};
	const memberColor = (c: string): MemberColor => (isMemberColor(c) ? c : 'member-1');

	let canvas: HTMLCanvasElement;
	let onionCanvas: HTMLCanvasElement;
	let onionCtx: CanvasRenderingContext2D;
	let live: LiveShare | undefined;
	let guessGame: GuessGame | undefined;
	const liveStatus = $state({ active: false, online: true, busy: false });
	function liveLeft(items: DrawItem[]) {
		strokes = [...items, ...strokes];
		count = strokes.length;
		blank = isBlank(strokes);
		redraw();
	}
	$effect(() => {
		void count;
		void sel;
		live?.sync(strokes, selected !== null);
	});
	let linesCanvas: HTMLCanvasElement;
	let linesCtx: CanvasRenderingContext2D;
	let scratch: HTMLCanvasElement | undefined;
	let holder: HTMLDivElement;
	let ctx: CanvasRenderingContext2D;
	let tool = $state<DrawTool>('pen');
	let color = $state<InkColor>('draw-black');
	let size = $state<BrushSize>('medium');
	/** Opacity of the next pen stroke or shape (hub-cn7.13). */
	let alpha = $state(1);
	let recent = $state<string[]>([]);
	let picking = $state(false);
	let shapePicking = $state(false);
	/** The shape or stamp the next drag places; null means freehand drawing. */
	let shapeKind = $state<ShapeKind | null>(null);
	let filled = $state(false);
	let fillStyle = $state<FillStyle>('solid'); // what the bucket paints (hub-t27j.2)
	let gradEnd = $state(DEFAULT_GRADIENT_END); // bottom color of a gradient fill (hub-t27j.3)
	let lineStyle = $state<LineStyle>('solid'); // outline style of the next shape (hub-cn7.17)
	/** Eyedropper mode (hub-cn7.14): a tap or drag picks the color under the finger, then it switches off. */
	let dropper = $state(false);
	let drop = $state<{ x: number; y: number; color: string } | null>(null);
	/** Paint-bucket mode: a tap fills the closed area under it. */
	let bucket = $state(false);
	let mirrorN = $state<MirrorCount | null>(null); // mirror mode: copies per stroke (hub-cn7.18)
	let kaleidoN = $state<KaleidoscopeCount | null>(null); // kaleidoscope: slices per stroke (hub-t27j.1)
	let boardSize = $state({ w: 0, h: 0 }); // CSS px, for the mirror guides
	// hub-t27j.16: the ruler is an overlay (never ink, never saved). A stroke that starts near its edge is pulled onto it.
	let ruler = $state<Ruler | null>(null);
	let rulerEdge: Edge | null = null;
	// hub-t27j.24: the protractor overlay (never ink, never saved). A stroke that starts at its center
	// becomes a straight ray at the nearest 15 degrees once the pen has moved away from the center.
	let protractor = $state<Protractor | null>(null);
	let protractorRay: { angle: number | null } | null = null;
	/** Wiggle (hub-t27j.4): lines boil. The variant is painted only; stored strokes never change. */
	let wiggleOn = $state(false);
	let wiggleVariant: number | null = null; // null = paint the strokes as drawn
	let wiggleMoving = $state(false);
	$effect(() => {
		wiggleMoving = false;
		if (!wiggleOn || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
		wiggleMoving = true;
		let v = 0;
		const timer = setInterval(() => {
			v = (v + 1) % WIGGLE_VARIANTS;
			wiggleVariant = v;
			redraw();
		}, 1000 / WIGGLE_FPS);
		return () => {
			clearInterval(timer);
			wiggleVariant = null;
			redraw();
		};
	});
	/** Run `fn` with the strokes painted as drawn (exports and thumbnails never carry a wiggle frame). */
	function stillFrame<T>(fn: () => T): T {
		const v = wiggleVariant;
		const t = animT; // tap to animate (hub-t27j.5): the motion loop pauses for the export too
		if (v === null && t === null) return fn();
		wiggleVariant = null;
		animT = null;
		redraw();
		try {
			return fn();
		} finally {
			wiggleVariant = v;
			animT = t;
			redraw();
		}
	}
	/** Fold-the-paper monster game in play (hub-t27j.9); null when not playing. */
	let monster = $state<MonsterGame | null>(null);
	let monsterFloor = 0; // history depth when this turn began: Undo never reaches into an earlier player's ink
	/** Text mode: a tap on the board types words; a tap on placed text selects it. */
	let textMode = $state(false);
	let textSize = $state<TextSize>('large');
	let editing = $state<{
		x: number;
		y: number;
		size: number;
		box?: { w: number; h: number };
		rot: number;
		color: string;
		value: string;
	} | null>(null);
	let editItem: TextItem | null = null;
	let textTap: Pt | null = null;
	let count = $state(0); // strokes drawn, for the undo/clear/post enabled state
	let blank = $state(true);
	let choosing = $state(false);
	/** What the "Who drew it?" picker is for. */
	let chooseFor = $state<'post' | 'save'>('post');
	/** The saved drawing being edited, so Save overwrites it. */
	let saved = $state<{ id: string; memberId: string } | null>(null);
	let note = $state('');
	let mine = $state<SavedRow[] | null>(null);
	let browsing = $state(false);
	let artBook = $state(false);
	/** The coloring page under the ink, or null for a blank board. */
	let page = $state<PageId | null>(null);
	let pagePicking = $state(false);
	// How-to-draw guide (hub-t27j.12): faint lines to trace, a screen overlay that is never ink.
	let guidePicking = $state(false);
	let guide = $state<{ id: GuideId; step: number; steps: PathCmd[][][] } | null>(null);
	async function pickGuide(id: GuideId) {
		guidePicking = false;
		const art = await import('#lib/domain/drawing-guide-art.js');
		guide = { id, step: 0, steps: art.GUIDES[id] };
	}
	function pickPage(id: PageId | null) {
		pagePicking = false;
		if (id === page) return;
		page = id;
		if (id) layers = { ...layers, picture: true };
		if (id && photoId) pickPhoto(null);
		commit();
		strokes = [];
		count = 0;
		blank = true;
		saved = null;
		resetHistory();
		drawLines();
		redraw();
	}
	/** Background color under the ink (a COLOR_GRID color), or null for paper. Erasing reveals it. */
	let bg = $state<string | null>(null);
	let bgPicking = $state(false);
	function pickBg(c: string | null) {
		bgPicking = false;
		bg = c;
	}
	/** A library photo under the ink (non-erasable, like a coloring page), or null. */
	let photoId = $state<string | null>(null);
	let photoPicking = $state(false);
	let photos = $state<PhotoRow[] | null>(null);
	let photoCanvas: HTMLCanvasElement;
	let photoCtx: CanvasRenderingContext2D;
	let photoImg: HTMLImageElement | null = null;
	let photoSrc = '';
	let photoLoad = 0;

	/** The photo, whole and centred, on its own layer under the ink. */
	function drawPhoto() {
		photoCtx.setTransform(1, 0, 0, 1, 0, 0);
		photoCtx.clearRect(0, 0, photoCanvas.width, photoCanvas.height);
		if (!photoImg || !photoId) return;
		const r = containRect(
			{ w: photoImg.naturalWidth, h: photoImg.naturalHeight },
			{ w: photoCanvas.width, h: photoCanvas.height }
		);
		photoCtx.drawImage(photoImg, r.x, r.y, r.w, r.h);
	}

	/** Fetch the display-resolution cached copy that fits the board's orientation and size. */
	function loadPhoto() {
		if (!photoId) {
			photoLoad++;
			photoImg = null;
			photoSrc = '';
			drawPhoto();
			return;
		}
		const src = photoUrl(photoId, photoSize({ w: canvas.width, h: canvas.height }));
		// A resize clears the layer: put the copy we have back at once, so the picture never blinks
		// out (or goes missing from a save) while a better-fitting size downloads.
		drawPhoto();
		if (src === photoSrc && photoImg) return;
		const mine = ++photoLoad;
		const img = new Image();
		img.onload = () => {
			if (mine !== photoLoad) return;
			photoImg = img;
			photoSrc = src;
			drawPhoto();
		};
		img.onerror = () => {
			if (mine !== photoLoad) return;
			if (photoImg) return; // keep showing the copy we already have
			photoId = null;
			photoImg = null;
			photoSrc = '';
			drawPhoto();
			note = 'Could not load that photo.';
		};
		img.src = src;
	}

	async function openPhotos() {
		photoPicking = true;
		note = '';
		try {
			const res = await fetch('/api/photo/slideshow?limit=60&seed=draw');
			photos = res.ok ? await res.json() : [];
		} catch {
			photos = [];
		}
	}

	function pickPhoto(id: string | null) {
		photoPicking = false;
		if (id === photoId) return;
		if (id && page) pickPage(null); // page-space strokes do not belong on a photo
		photoId = id;
		photoImg = null; // never show the previous photo while the new one loads
		if (id) layers = { ...layers, picture: true };
		photoSrc = '';
		loadPhoto();
	}
	/** Which layers are showing (not saved: a reopened drawing shows everything). */
	let layers = $state<LayerVisibility>(ALL_VISIBLE);
	let layersPicking = $state(false);
	const hasPicture = $derived(photoId !== null || page !== null);
	const layerName = (l: Layer): string =>
		l === 'picture'
			? photoId
				? 'Photo'
				: page
					? pageLabel(page)
					: LAYER_LABELS[l]
			: LAYER_LABELS[l];
	let dpr = 1;
	let strokes: DrawItem[] = [];
	let current: Stroke | null = null;
	let draft: Shape | null = null;
	/** The shape just placed: still editable (move, resize, rotate) until something else is done. */
	let selected: Shape | TextItem | null = null;
	let sel = $state<{
		corners: string;
		resize: Pt;
		rotate: Pt;
		rot: number;
	} | null>(null);
	let gesture: {
		kind: 'move' | 'resize' | 'rotate';
		id: number;
		last: Pt;
		/** Text already selected before this touch: a tap that goes nowhere then edits it. */
		editOnTap?: boolean;
		travel: number;
	} | null = null;
	let armed = false;
	// Lasso (hub-t27j.6): the loop being drawn, the selected strokes (indices into `strokes`) and their frame.
	let lassoMode = $state(false);
	let lassoLoop = $state<Pt[] | null>(null);
	let lassoIdx: number[] = [];
	let lasso = $state<{ frame: Box; handle: Pt; count: number } | null>(null);
	let lassoDrag: {
		kind: 'move' | 'resize';
		id: number;
		from: Pt;
		frame: Box;
		origs: Stroke[];
		before: Board<DrawItem>;
		moved: boolean;
	} | null = null;
	let dragged = 0;
	let anchor = { x: 0, y: 0 };
	let activeId = -1;
	let rect: DOMRect;
	// hub-cn7.24: pinch to zoom, two-finger pan. Touch fingers on the canvas, in holder coordinates.
	let view = $state<View>(FIT);
	const touches = new SvelteMap<number, Pt>();
	const guard = createPalmGuard();
	const css: Record<string, string> = {};

	/** The board's default backdrop: a theme token, not an ink swatch. */
	const PAPER = 'draw-paper';

	/** Token color as the browser resolves it (canvas cannot use Tailwind classes). */
	function token(name: string): string {
		if (!isInkToken(name) && name !== PAPER) return name; // a computed oklch color from the grid
		css[name] ??= getComputedStyle(document.documentElement)
			.getPropertyValue(`--color-${name}`)
			.trim();
		return css[name];
	}

	/** One segment of a stroke; a mirrored stroke repeats it in every reflected position. */
	function segment(s: Stroke, i: number) {
		const to = s.points[i];
		const from = s.points[Math.max(0, i - 1)];
		if (isBrushTool(s.tool) && BRUSHES[s.tool].kind !== 'wash' && s.tool !== 'glitter') {
			const tool = s.tool;
			const along = tool === 'rainbow' ? lengthAt(s.points, i - 1 < 0 ? 0 : i - 1) : 0;
			const paint = (f: DrawPoint, t: DrawPoint, k: number) =>
				paintBrushSegment(
					ctx,
					tool,
					(s.seed ?? 0) + k,
					i,
					f,
					t,
					token(s.color),
					s.alpha ?? 1,
					along
				);
			if (!s.mirror) return paint(from, to, 0);
			const a = mirrorPoints(from.x, from.y, s.mirror);
			const b = mirrorPoints(to.x, to.y, s.mirror);
			for (let k = 0; k < a.length; k++) paint({ ...from, ...a[k] }, { ...to, ...b[k] }, k);
			return;
		}
		if (!s.mirror) return segmentLine(s, from, to);
		const a = mirrorPoints(from.x, from.y, s.mirror);
		const b = mirrorPoints(to.x, to.y, s.mirror);
		for (let k = 0; k < a.length; k++) segmentLine(s, { ...from, ...a[k] }, { ...to, ...b[k] });
	}

	function segmentLine(s: Stroke, from: DrawPoint, to: DrawPoint) {
		ctx.globalCompositeOperation = s.tool === 'eraser' ? 'destination-out' : 'source-over';
		ctx.globalAlpha = 1;
		ctx.strokeStyle = token(s.color);
		ctx.lineCap = 'round';
		ctx.lineJoin = 'round';
		ctx.lineWidth = (from.w + to.w) / 2;
		ctx.beginPath();
		ctx.moveTo(from.x, from.y);
		ctx.lineTo(to.x, to.y);
		ctx.stroke();
	}

	/** Highlighter and faded pen strokes are one translucent path, so their own overlaps do not darken. */
	const translucent = (s: Stroke) =>
		s.tool === 'highlighter' || (s.tool === 'pen' && isTranslucent(s.alpha));

	function highlight(s: Stroke) {
		if (!s.mirror) return highlightPath(s, s.points);
		const m = s.mirror;
		const copies = s.points.map((p) => mirrorPoints(p.x, p.y, m));
		for (let k = 0; k < m.n; k++)
			highlightPath(
				s,
				s.points.map((p, i) => ({ ...p, ...copies[i][k] }))
			);
	}

	/** Watercolor and glitter are whole-stroke paints (one path, then sparkles), redrawn as the stroke grows. */
	const whole = (t: string) => t === 'watercolor' || t === 'glitter';

	/** A watercolor wash or glitter stroke, once per mirror copy. */
	function wash(s: Stroke) {
		const m = s.mirror;
		const paintOne = s.tool === 'glitter' ? paintGlitter : paintWash;
		const sparkle = token(PAPER);
		if (!m) return paintOne(ctx, s.points, s.seed ?? 0, token(s.color), s.alpha ?? 1, sparkle);
		const copies = s.points.map((p) => mirrorPoints(p.x, p.y, m));
		for (let k = 0; k < m.n; k++)
			paintOne(
				ctx,
				s.points.map((p, i) => ({ ...p, ...copies[i][k] })),
				(s.seed ?? 0) + k,
				token(s.color),
				s.alpha ?? 1,
				sparkle
			);
	}

	function highlightPath(s: Stroke, pts: DrawPoint[]) {
		const hl = s.tool === 'highlighter';
		ctx.globalCompositeOperation = 'source-over';
		ctx.globalAlpha = hl ? HIGHLIGHTER_ALPHA : (s.alpha ?? 1);
		ctx.strokeStyle = token(s.color);
		ctx.lineCap = 'round';
		ctx.lineJoin = 'round';
		ctx.lineWidth = hl ? pts[0].w : pts.reduce((t, p) => t + p.w, 0) / pts.length;
		ctx.beginPath();
		ctx.moveTo(pts[0].x, pts[0].y);
		for (const p of pts) ctx.lineTo(p.x, p.y);
		if (pts.length === 1) ctx.lineTo(pts[0].x + 0.01, pts[0].y);
		ctx.stroke();
		ctx.globalAlpha = 1;
	}

	function tracePath(cmds: PathCmd[], c2: CanvasRenderingContext2D = ctx) {
		for (const c of cmds) {
			if (c[0] === 'M') c2.moveTo(c[1], c[2]);
			else if (c[0] === 'L') c2.lineTo(c[1], c[2]);
			else if (c[0] === 'C') c2.bezierCurveTo(c[1], c[2], c[3], c[4], c[5], c[6]);
			else if (c[0] === 'E') {
				c2.moveTo(c[1] + c[3], c[2]);
				c2.ellipse(c[1], c[2], Math.max(0, c[3]), Math.max(0, c[4]), 0, 0, Math.PI * 2);
			} else c2.closePath();
		}
	}

	/** The coloring page's lines, on their own layer above the ink so nothing can erase them. */
	function drawLines() {
		linesCtx.setTransform(1, 0, 0, 1, 0, 0);
		linesCtx.clearRect(0, 0, linesCanvas.width, linesCanvas.height);
		if (!page) return;
		const cssSize = { w: canvas.width / dpr, h: canvas.height / dpr };
		linesCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
		linesCtx.strokeStyle = token('draw-black');
		linesCtx.lineCap = linesCtx.lineJoin = 'round';
		linesCtx.lineWidth = pageLineWidth(pageFit(cssSize).s);
		for (const path of pagePaths(page, cssSize)) {
			linesCtx.beginPath();
			tracePath(path, linesCtx);
			linesCtx.stroke();
		}
	}

	/** The pixels as the kid sees them: ink with the page's lines on top. Fill treats lines as walls. */
	function sampleBoard(): Uint8ClampedArray {
		const w = canvas.width;
		const h = canvas.height;
		scratch ??= document.createElement('canvas');
		scratch.width = w;
		scratch.height = h;
		const c = scratch.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D;
		if (photoId && layers.picture) c.drawImage(photoCanvas, 0, 0);
		c.drawImage(canvas, 0, 0);
		if (page && layers.picture) c.drawImage(linesCanvas, 0, 0);
		return c.getImageData(0, 0, w, h).data;
	}

	/** The pickers also restyle the shape that is still selected (the tool setting stays for the next one). */
	function restyle(style: ShapeStyle) {
		if (!selected) return;
		const next = isText(selected)
			? restyleText(selected, { color: style.color })
			: restyleShape(selected, style);
		if (next === selected) return;
		Object.assign(selected, next);
		if (style.color) recent = pushRecent(recent, style.color);
		redraw();
		syncSel();
	}

	function syncSel() {
		if (!selected) {
			sel = null;
			return;
		}
		const h = isText(selected) ? textHandles(selected) : handlePoints(selected);
		const w = canvas.width / dpr;
		const ht = canvas.height / dpr;
		sel = {
			corners: (isText(selected) ? textCorners(selected) : selectionCorners(selected))
				.map((p) => `${p.x},${p.y}`)
				.join(' '),
			resize: clampPoint(h.resize, w, ht),
			rotate: clampPoint(h.rotate, w, ht),
			rot: rotationOf(selected)
		};
	}

	function commit() {
		selected = null;
		gesture = null;
		lassoClear();
		syncSel();
	}

	/** Clone the selected shape or text slightly offset so kids can stamp matching copies easily. */
	function duplicateSelected() {
		if (!selected) return;
		const clone = isText(selected) ? moveText(selected, 28, 28) : moveShape(selected, 28, 28);
		strokes.push(clone);
		history = recordAdd(history, clone);
		selected = clone;
		count = strokes.length;
		blank = isBlank(strokes);
		syncLast();
		syncSel();
		redraw();
	}

	/** Remove the selected shape or text as one undoable step. */
	function deleteSelected() {
		if (!selected) return;
		const i = strokes.indexOf(selected);
		if (i < 0) return;
		const before = boardNow();
		strokes.splice(i, 1);
		selected = null;
		gesture = null;
		history = record(history, { type: 'replace', before, after: boardNow() });
		count = strokes.length;
		blank = isBlank(strokes);
		syncLast();
		syncSel();
		redraw();
	}

	/** The strokes the lasso holds right now, in board order: what later features (animate) build on. */
	const lassoStrokes = (): Stroke[] => lassoIdx.map((i) => strokes[i] as Stroke);
	function lassoShow() {
		const ink = inkBounds(lassoStrokes());
		if (!ink) return lassoClear();
		const frame = frameOf(ink);
		lasso = {
			frame,
			handle: clampPoint(resizeHandle(frame), canvas.width / dpr, canvas.height / dpr),
			count: lassoIdx.length
		};
	}
	function lassoClear() {
		lassoIdx = [];
		lassoLoop = null;
		lassoDrag = null;
		lasso = null;
	}
	function lassoStart(kind: 'move' | 'resize', e: PointerEvent, host: Element) {
		if (!lasso) return;
		e.preventDefault();
		e.stopPropagation();
		try {
			host.setPointerCapture(e.pointerId);
		} catch {
			// Synthetic pointers (tests) are not active pointers.
		}
		activeId = e.pointerId;
		lassoDrag = {
			kind,
			id: e.pointerId,
			from: canvasPt(e),
			frame: lasso.frame,
			origs: lassoStrokes(),
			before: boardNow(),
			moved: false
		};
	}
	function lassoDown(e: PointerEvent) {
		const p = canvasPt(e);
		if (lasso && inBox(p, lasso.frame, 24)) return lassoStart('move', e, canvas);
		lassoClear();
		lassoLoop = [p];
	}
	function lassoMove(e: PointerEvent) {
		if (e.pointerId !== activeId) return;
		const p = canvasPt(e);
		if (lassoLoop) {
			const last = lassoLoop[lassoLoop.length - 1];
			if (Math.hypot(p.x - last.x, p.y - last.y) >= 3) lassoLoop = [...lassoLoop, p];
			return;
		}
		const d = lassoDrag;
		if (!d || e.pointerId !== d.id) return;
		const t = d.kind === 'move' ? moveBy(p.x - d.from.x, p.y - d.from.y) : resizeTo(d.frame, p);
		transformStrokes(d.origs, t).forEach((s, k) => (strokes[lassoIdx[k]] = s));
		d.moved = true;
		lassoShow();
		redraw();
	}
	function lassoEnd(e: PointerEvent) {
		if (e.pointerId !== activeId) return;
		activeId = -1;
		const loop = lassoLoop;
		lassoLoop = null;
		if (loop) {
			lassoIdx = e.type === 'pointerup' && isLoop(loop) ? selectInside(strokes, loop) : [];
			lassoShow();
			return;
		}
		const d = lassoDrag;
		lassoDrag = null;
		// One move, resize or copy is one Undo step.
		if (d?.moved) {
			history = record(history, { type: 'replace', before: d.before, after: boardNow() });
			// Live share: the moved ink replaces the old (undo the tail, re-add it).
			live?.sync(strokes, false);
		}
	}
	function lassoCopy() {
		if (!lasso) return;
		const size = { w: canvas.width / dpr, h: canvas.height / dpr };
		const copies = copyStrokes(lassoStrokes(), copyOffset(lasso.frame, size)).map(stripMotion);
		strokes.push(...copies);
		history = recordAdd(history, ...copies);
		lassoIdx = copies.map((_, k) => strokes.length - copies.length + k);
		count = strokes.length;
		blank = isBlank(strokes);
		syncLast();
		lassoShow();
		redraw();
	}

	const canvasPt = (e: PointerEvent): Pt => {
		const r = canvas.getBoundingClientRect();
		return { x: (e.clientX - r.left) / view.scale, y: (e.clientY - r.top) / view.scale };
	};

	const holderPt = (e: PointerEvent): Pt => {
		const r = holder.getBoundingClientRect();
		return { x: e.clientX - r.left, y: e.clientY - r.top };
	};

	/** A second finger turns the touch into a pinch: the first finger's stroke is dropped, no stray mark. */
	function zoomDown(e: PointerEvent): boolean {
		if (e.pointerType !== 'touch' || !guard.accepts('touch')) return false;
		touches.set(e.pointerId, holderPt(e));
		if (touches.size < 2) return false;
		if (current || draft) {
			current = null;
			draft = null;
			activeId = -1;
			redraw();
		}
		return true;
	}

	function zoomMove(e: PointerEvent): boolean {
		if (!touches.has(e.pointerId) || touches.size < 2) return false;
		const [a, b] = [...touches.values()];
		const [first] = [...touches.keys()];
		const p = holderPt(e);
		const moved = first === e.pointerId ? [p, b] : [a, p];
		view = pinch(view, a, b, moved[0], moved[1], boardSize);
		touches.set(e.pointerId, p);
		return true;
	}

	function startGesture(
		kind: 'move' | 'resize' | 'rotate',
		e: PointerEvent,
		host: Element,
		editOnTap = false
	) {
		e.preventDefault();
		e.stopPropagation();
		try {
			host.setPointerCapture(e.pointerId);
		} catch {
			// Synthetic pointers (tests) are not active pointers; real ones always capture.
		}
		activeId = e.pointerId;
		gesture = { kind, id: e.pointerId, last: canvasPt(e), travel: 0, editOnTap };
	}

	function moveGesture(e: PointerEvent) {
		if (!gesture || !selected || e.pointerId !== gesture.id) return;
		const p = canvasPt(e);
		gesture.travel += Math.hypot(p.x - gesture.last.x, p.y - gesture.last.y);
		const dx = p.x - gesture.last.x;
		const dy = p.y - gesture.last.y;
		const next = isText(selected)
			? gesture.kind === 'move'
				? moveText(selected, dx, dy)
				: gesture.kind === 'resize'
					? resizeText(selected, p)
					: rotateText(selected, gesture.last, p)
			: gesture.kind === 'move'
				? moveShape(selected, dx, dy)
				: gesture.kind === 'resize'
					? resizeShape(selected, p)
					: rotateShape(selected, gesture.last, p);
		Object.assign(selected, next);
		gesture.last = p;
		redraw();
		syncSel();
	}

	function endGesture(e: PointerEvent) {
		if (!gesture || e.pointerId !== gesture.id) return;
		const tapped = gesture.editOnTap && gesture.travel < TEXT_TAP_SLOP;
		gesture = null;
		activeId = -1;
		if (tapped && selected && isText(selected)) {
			const t = selected;
			commit();
			openEditor({ x: 0, y: 0 }, t);
		}
	}

	// --- Text tool (hub-cn7.23) ---
	const TEXT_TAP_SLOP = 12;
	const fontFamily = () =>
		getComputedStyle(document.documentElement).getPropertyValue('--font-sans').trim();
	/** Width of one line at `size`, as the canvas will draw it. */
	function measurer(size: number): (line: string) => number {
		ctx.font = textFont(size, fontFamily());
		return (line) => ctx.measureText(line).width;
	}
	const boardCss = () => ({ w: canvas.width / dpr, h: canvas.height / dpr });

	function openEditor(at: Pt, item: TextItem | null) {
		editItem = item;
		const size = item?.size ?? TEXT_SIZE_PX[textSize];
		const o = item ? { x: item.x0, y: item.y0 } : textOrigin(at, size, boardCss());
		editing = {
			...o,
			size,
			rot: item?.rot ?? 0,
			box: item ? { w: item.x1 - item.x0, h: item.y1 - item.y0 } : undefined,
			color: token(item?.color ?? color),
			value: item?.text ?? ''
		};
		if (item) redraw(); // the field stands in for the text while it is typed over
	}

	/** The field lost focus or Done was pressed: keep, change or drop the text. Safe to call twice. */
	function finishText(raw: string) {
		if (!editing) return;
		const o = editing;
		const item = editItem;
		editing = null;
		editItem = null;
		const text = cleanText(raw);
		if (item) {
			const before = boardNow();
			const old = { ...item };
			before.items = before.items.map((x) => (x === item ? old : x));
			if (text)
				selected = Object.assign(item, relayoutText({ ...item, text }, measurer(item.size)));
			else strokes = strokes.filter((x) => x !== item);
			if (text !== old.text)
				history = record(history, { type: 'replace', before, after: boardNow() });
		} else if (text) {
			const t = makeText(text, color, o.size, { x: o.x, y: o.y }, measurer(o.size));
			strokes.push(t);
			selected = t;
			history = recordAdd(history, t);
			recent = pushRecent(recent, t.color);
		}
		count = strokes.length;
		blank = isBlank(strokes);
		redraw();
		syncSel();
	}

	function setTextSize(k: TextSize) {
		textSize = k;
		if (!selected || !isText(selected)) return;
		Object.assign(selected, restyleText(selected, { size: TEXT_SIZE_PX[k] }));
		redraw();
		syncSel();
	}

	function paintText(t: TextItem) {
		if (t === editItem) return;
		const m = measurer(t.size);
		Object.assign(t, relayoutText(t, m));
		ctx.save();
		if (t.rot) {
			const c = shapeCenter(t);
			ctx.translate(c.x, c.y);
			ctx.rotate(t.rot);
			ctx.translate(-c.x, -c.y);
		}
		ctx.globalCompositeOperation = 'source-over';
		ctx.globalAlpha = 1;
		ctx.fillStyle = token(t.color);
		ctx.textBaseline = 'middle';
		ctx.textAlign = 'left';
		const lh = t.size * TEXT_LINE_HEIGHT;
		textLines(t.text).forEach((line, i) => ctx.fillText(line, t.x0, t.y0 + (i + 0.5) * lh));
		ctx.restore();
	}

	function paintShape(s: Shape) {
		ctx.save();
		if (s.rot) {
			const c = shapeCenter(s);
			ctx.translate(c.x, c.y);
			ctx.rotate(s.rot);
			ctx.translate(-c.x, -c.y);
		}
		ctx.globalCompositeOperation = 'source-over';
		ctx.globalAlpha = s.alpha ?? 1;
		ctx.strokeStyle = ctx.fillStyle = token(s.color);
		ctx.lineCap = 'round';
		ctx.lineJoin = 'round';
		ctx.lineWidth = s.width;
		const dash = dashPattern(s.dash, s.width);
		for (const part of shapeParts(s)) {
			ctx.beginPath();
			tracePath(part.cmds);
			if (part.kind === 'solid' || (part.kind === 'body' && s.filled)) ctx.fill();
			if (part.kind !== 'solid') {
				ctx.setLineDash(dash);
				ctx.stroke();
			}
		}
		ctx.restore();
	}

	/** A canvas pattern of `id` in `color`, anchored at the canvas origin so tiles line up. */
	function patternPaint(id: PatternId, color: string): CanvasPattern | string {
		const size = Math.max(4, Math.round(PATTERN_CELL_CSS * dpr));
		const tile = document.createElement('canvas');
		tile.width = tile.height = size;
		const t = tile.getContext('2d');
		if (!t) return token(color);
		t.putImageData(new ImageData(patternTile(id, size, [0, 0, 0]), size, size), 0, 0);
		t.globalCompositeOperation = 'source-in';
		t.fillStyle = token(color);
		t.fillRect(0, 0, size, size);
		return ctx.createPattern(tile, 'repeat') ?? token(color);
	}

	/** Replay a fill as row runs; if the canvas was resized since, flood again from the same spot. */
	function paintFill(f: FillItem) {
		let spans = f.spans;
		if (f.w !== canvas.width || f.h !== canvas.height) {
			const again = makeFill(
				sampleBoard(),
				canvas.width,
				canvas.height,
				(f.x * canvas.width) / f.w,
				(f.y * canvas.height) / f.h,
				f.color,
				f.tolerance,
				((f.gap ?? 0) * canvas.width) / f.w,
				f.pattern,
				f.grad
			);
			if (!again) return;
			Object.assign(f, again);
			spans = f.spans;
		}
		ctx.save();
		ctx.setTransform(1, 0, 0, 1, 0, 0);
		ctx.globalCompositeOperation = 'source-over';
		ctx.globalAlpha = 1;
		const g = f.grad && gradientStops(spans, token(f.color), token(f.grad));
		if (g) {
			const lg = ctx.createLinearGradient(0, g.y0, 0, g.y1);
			for (const [at, c] of g.stops) lg.addColorStop(at, c);
			ctx.fillStyle = lg;
		} else ctx.fillStyle = f.pattern ? patternPaint(f.pattern, f.color) : token(f.color);
		for (let i = 0; i < spans.length; i += 3)
			ctx.fillRect(spans[i + 1], spans[i], spans[i + 2] - spans[i + 1] + 1, 1);
		ctx.restore();
	}

	function paint(s: DrawItem) {
		if (isFill(s)) paintFill(s);
		else if (isText(s)) paintText(s);
		else if (isShape(s)) paintShape(s);
		else if (translucent(s)) highlight(s);
		else if (whole(s.tool)) wash(s);
		else for (let i = 0; i < s.points.length; i++) segment(s, i);
	}

	// Tap to animate (hub-t27j.5): seconds into the loop (null = still) and the loop's frame request.
	let animT: number | null = null;
	let animRaf = 0;
	let animCentres = new Map<number, Pt>();
	let animated = $state(0);

	/** Paint a stroke, carried along its motion when it has one: only the paint moves, never the points. */
	function paintMoving(s: DrawItem) {
		const m = animT !== null && isAnimated(s) ? s.motion : null;
		const c = m && animCentres.get(m.group);
		if (!m || !c || animT === null) return paint(s);
		const o = motionAt(
			m.kind,
			animT,
			{ w: canvas.width / dpr, h: canvas.height / dpr },
			m.group * PHASE_STEP
		);
		ctx.save();
		ctx.translate(c.x + o.dx, c.y + o.dy);
		ctx.rotate(o.rot);
		ctx.translate(-c.x, -c.y);
		paint(s);
		ctx.restore();
	}

	/** Start the loop if anything is animated (idempotent). It stops itself when nothing is, or for reduced motion. */
	function animKick() {
		animated = strokes.filter(isAnimated).length;
		if (animRaf || !animated || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
		const t0 = performance.now();
		const tick = (now: number) => {
			if (!hasMotion(strokes)) {
				animRaf = 0;
				animT = null;
				return redraw();
			}
			animT = (now - t0) / 1000;
			animCentres = groupCentres(strokes);
			if (!playing) redraw();
			animRaf = requestAnimationFrame(tick);
		};
		animRaf = requestAnimationFrame(tick);
	}

	/** Give the lasso's ink a motion (or Stop it): one Undo step. */
	function lassoMotion(kind: MotionKind | null) {
		if (!lasso) return;
		const before = boardNow();
		strokes = kind ? setMotion(strokes, lassoIdx, kind) : stopMotion(strokes, lassoIdx);
		if (strokes.every((it, i) => it === before.items[i])) return;
		history = record(history, { type: 'replace', before, after: boardNow() });
		animKick();
		redraw();
	}

	$effect(() => () => cancelAnimationFrame(animRaf));

	function redraw(list: DrawItem[] = strokes) {
		ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
		ctx.clearRect(0, 0, canvas.width, canvas.height);
		if (list === strokes) for (const s of live?.items() ?? []) paint(s);
		for (const s of wiggleVariant === null ? list : wiggleItems(list, wiggleVariant))
			paintMoving(s);
		if (current) paint(current);
		if (draft) paintShape(draft);
	}

	function fit() {
		dpr = window.devicePixelRatio || 1;
		const w = Math.max(1, Math.round(holder.clientWidth * dpr));
		const h = Math.max(1, Math.round(holder.clientHeight * dpr));
		if (canvas.width === w && canvas.height === h) return;
		boardSize = { w: w / dpr, h: h / dpr };
		view = clampView(view, boardSize);
		if (ruler) ruler = clampRuler(ruler, boardSize);
		if (protractor) protractor = clampProtractor(protractor, boardSize);
		canvas.width = linesCanvas.width = photoCanvas.width = onionCanvas.width = w;
		canvas.height = linesCanvas.height = photoCanvas.height = onionCanvas.height = h;
		drawLines();
		loadPhoto();
		redraw();
		drawOnion();
	}

	/** Paint items onto another canvas of the board's size (the paint helpers draw on `ctx`). */
	function paintOn(c: CanvasRenderingContext2D, items: readonly DrawItem[]) {
		const real = ctx;
		ctx = c;
		try {
			c.setTransform(dpr, 0, 0, dpr, 0, 0);
			for (const s of items) paint(s);
		} finally {
			ctx = real;
		}
	}

	/** One frame of a time-lapse video (hub-t27j.17): paper, picture, the ink so far, coloring lines. */
	let videoFull: HTMLCanvasElement | null = null;
	function composeVideoFrame(
		items: DrawItem[],
		out: CanvasRenderingContext2D,
		w: number,
		h: number
	) {
		videoFull ??= document.createElement('canvas');
		videoFull.width = canvas.width;
		videoFull.height = canvas.height;
		paintOn(videoFull.getContext('2d') as CanvasRenderingContext2D, items);
		out.fillStyle = token(bg ?? PAPER);
		out.fillRect(0, 0, w, h);
		if (photoId && layers.picture) out.drawImage(photoCanvas, 0, 0, w, h);
		out.drawImage(videoFull, 0, 0, w, h);
		if (layers.picture) out.drawImage(linesCanvas, 0, 0, w, h);
	}

	/** Flipbook (hub-cn7.25): frames and their thumbnails; the live strokes/history are the current frame. */
	let flip = $state.raw<Flipbook<DrawItem> | null>(null);
	let flipOn = $state(false);
	let onion = $state(true);
	let thumbs = $state<string[]>([]);

	/** The previous frame, faint under the current one. Its own canvas, so it is never exported. */
	function drawOnion() {
		onionCtx.setTransform(1, 0, 0, 1, 0, 0);
		onionCtx.clearRect(0, 0, onionCanvas.width, onionCanvas.height);
		const prev = flip && flipOn && onion && !playing ? onionItems(flip) : null;
		if (prev) paintOn(onionCtx, prev);
	}

	function frameThumb(items: readonly DrawItem[]): string {
		const { width, height } = fitWithin(canvas.width, canvas.height, 160);
		const full = document.createElement('canvas');
		full.width = canvas.width;
		full.height = canvas.height;
		paintOn(full.getContext('2d') as CanvasRenderingContext2D, items);
		const out = document.createElement('canvas');
		out.width = width;
		out.height = height;
		const o = out.getContext('2d') as CanvasRenderingContext2D;
		o.fillStyle = token(bg ?? PAPER);
		o.fillRect(0, 0, width, height);
		o.drawImage(full, 0, 0, width, height);
		return out.toDataURL('image/png');
	}

	function refreshThumbs() {
		if (flip)
			thumbs = flip.frames.map((f, i) => frameThumb(i === flip!.current ? strokes : f.items));
	}

	/** Playback (hub-cn7.26): loops the frames on the board's canvas; a tap on the board stops it. */
	let playing = $state(false);
	let speed = $state<PlaySpeed>('medium');
	let playRaf = 0;

	function startPlay() {
		if (!flip || flip.frames.length < 2) return;
		commit();
		const frames = frameItems(storeFrame(flip, [...strokes], history));
		const first = flip.current;
		const t0 = performance.now();
		let shown = -1;
		playing = true;
		drawOnion();
		const tick = (now: number) => {
			const i = frameAt(now - t0, frames.length, fpsOf(speed), first);
			if (i !== shown) {
				shown = i;
				ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
				ctx.clearRect(0, 0, canvas.width, canvas.height);
				paintOn(ctx, frames[i]);
			}
			playRaf = requestAnimationFrame(tick);
		};
		playRaf = requestAnimationFrame(tick);
	}

	function stopPlay() {
		if (!playing) return;
		cancelAnimationFrame(playRaf);
		playing = false;
		redraw();
		drawOnion();
	}

	// Any change to the live frame (undo, redo, clear) ends playback.
	$effect(() => {
		void history;
		untrack(stopPlay);
	});

	/** Run a frame operation: write the live frame back, apply it, then put the new current frame on the board. */
	function frameOp(op: (fb: Flipbook<DrawItem>) => Flipbook<DrawItem> | null) {
		if (!flip) return;
		stopPlay();
		commit();
		hideToast();
		const next = op(storeFrame(flip, [...strokes], history));
		if (!next) return;
		flip = next;
		const frame = next.frames[next.current];
		history = frame.history;
		showBoard({ items: frame.items, page, photoId, bg, layers });
		refreshThumbs();
		drawOnion();
	}

	function toggleFlip() {
		stopPlay();
		commit();
		if (flipOn) {
			flip = flip && storeFrame(flip, [...strokes], history);
			flipOn = false;
		} else {
			flip = flip ? storeFrame(flip, [...strokes], history) : newFlipbook([...strokes], history);
			flipOn = true;
			refreshThumbs();
		}
		drawOnion();
	}

	// The current frame's thumbnail follows every change to the board's history.
	$effect(() => {
		void history;
		if (flipOn && flip && thumbs.length === flip.frames.length)
			thumbs[flip.current] = frameThumb(strokes);
	});

	/** A pen point of a stroke started at the protractor center, held on the snapped ray. */
	function protractorPoint<T extends { x: number; y: number }>(
		p: Protractor,
		ray: { angle: number | null },
		pt: T
	): T {
		ray.angle ??= aimAngle(p, pt);
		const q = ray.angle === null ? { x: p.cx, y: p.cy } : pointOnRay(p, ray.angle, pt);
		return { ...pt, x: q.x, y: monster ? clampToBand(monster, q.y, boardSize.h) : q.y };
	}

	/** A point pulled onto the locked ruler edge, then held inside the monster band so a tilted ruler can't leak ink out of it. */
	function onRuler<T extends { x: number; y: number }>(p: T): T {
		if (!rulerEdge) return p;
		const q = projectOnEdge(rulerEdge, p);
		return { ...p, x: q.x, y: monster ? clampToBand(monster, q.y, boardSize.h) : q.y };
	}

	function sample(e: PointerEvent, previous?: number) {
		const raw = strokeWidth(tool, e.pointerType, e.pressure, size);
		const y = (e.clientY - rect.top) / view.scale;
		return {
			x: (e.clientX - rect.left) / view.scale,
			y: monster ? clampToBand(monster, y, boardSize.h) : y,
			w: previous === undefined ? raw : smoothWidth(previous, raw)
		};
	}

	/** The color of the board under a pointer: every visible layer over the background. */
	function colorUnder(e: PointerEvent): { x: number; y: number; color: string } {
		const at = pixelAt(e.clientX, e.clientY, rect, canvas);
		scratch ??= document.createElement('canvas');
		scratch.width = scratch.height = 1;
		const one = scratch.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D;
		const read = (src: HTMLCanvasElement | null): Rgba => {
			one.clearRect(0, 0, 1, 1);
			if (src) one.drawImage(src, at.x, at.y, 1, 1, 0, 0, 1, 1);
			else {
				one.fillStyle = token(bg ?? PAPER);
				one.fillRect(0, 0, 1, 1);
			}
			return Array.from(one.getImageData(0, 0, 1, 1).data) as unknown as Rgba;
		};
		const back = read(null);
		const layer = (src: HTMLCanvasElement) => read(src);
		const stack: Rgba[] = [];
		if (photoId && layers.picture) stack.push(layer(photoCanvas));
		if (layers.drawing) stack.push(layer(canvas));
		if (page && layers.picture) stack.push(layer(linesCanvas));
		return {
			x: e.clientX - holder.getBoundingClientRect().left,
			y: e.clientY - holder.getBoundingClientRect().top,
			color: rgbCss(compositePixel(back, stack))
		};
	}

	/** Finish an eyedropper drag: the color becomes the ink and the tool switches off. */
	function dropEnd(e: PointerEvent) {
		activeId = -1;
		const picked = e.type === 'pointerup' && drop ? drop.color : null;
		drop = null;
		if (!picked) return;
		pick(picked);
		recent = pushRecent(recent, picked);
		dropper = false;
	}

	function down(e: PointerEvent) {
		guard.see(e.pointerType);
		if (zoomDown(e)) return;
		if (!guard.accepts(e.pointerType) || activeId !== -1 || (e.pointerType === 'mouse' && e.button))
			return;
		e.preventDefault();
		if (isDrawing(monster)) {
			// Only the current band takes ink: taps elsewhere, fills and text are ignored.
			const y = (e.clientY - canvas.getBoundingClientRect().top) / view.scale;
			if (bucket || textMode || !inBand(monster, y, boardSize.h)) return;
		}
		if (dropper) {
			// Sample before the drawing layer is revealed, so hidden layers are left out of the pick.
			try {
				canvas.setPointerCapture(e.pointerId);
			} catch {
				// Synthetic pointers (tests) are not active pointers.
			}
			commit();
			activeId = e.pointerId;
			rect = canvas.getBoundingClientRect();
			drop = colorUnder(e);
			return;
		}
		layers = revealForDrawing(layers);
		try {
			canvas.setPointerCapture(e.pointerId);
		} catch {
			// Synthetic pointers (tests) are not active pointers; real ones always capture.
		}
		activeId = e.pointerId;
		rect = canvas.getBoundingClientRect();
		if (lassoMode) return lassoDown(e);
		if (
			selected &&
			(isText(selected) ? hitText(selected, canvasPt(e)) : hitBody(selected, canvasPt(e)))
		) {
			startGesture('move', e, canvas, isText(selected));
			return;
		}
		armed = selected !== null;
		commit();
		dragged = 0;
		if (textMode) {
			const hit = textAt(strokes, canvasPt(e));
			if (hit) {
				selected = hit;
				syncSel();
				startGesture('move', e, canvas);
			} else if (armed) activeId = -1;
			else textTap = canvasPt(e);
			return;
		}
		if (bucket) {
			// Tap to fill: look at the ink as it stands, flood the area under the finger.
			activeId = -1;
			redraw();
			const item = makeFill(
				sampleBoard(),
				canvas.width,
				canvas.height,
				((e.clientX - rect.left) / view.scale) * dpr,
				((e.clientY - rect.top) / view.scale) * dpr,
				color,
				undefined,
				FILL_GAP_CSS * dpr,
				isPatternId(fillStyle) ? fillStyle : undefined,
				fillStyle === 'gradient' ? gradEnd : undefined
			);
			if (item) {
				strokes.push(item);
				history = recordAdd(history, item);
				recent = pushRecent(recent, color);
				count = strokes.length;
				blank = isBlank(strokes);
				paintFill(item);
			}
			return;
		}
		if (shapeKind) {
			const p = sample(e);
			anchor = { x: p.x, y: p.y };
			draft = makeShape(shapeKind, anchor, anchor);
			redraw();
			return;
		}
		smoother = smoothOn ? createSmoother() : null;
		const first = sample(e);
		smoother?.push(first);
		current = {
			tool,
			color,
			points: [first],
			...(isAlphaTool(tool) && isTranslucent(alpha) ? { alpha } : {}),
			...(isBrushTool(tool) ? { seed: newSeed() } : {})
		};
		rulerEdge = ruler ? nearEdge(ruler, current.points[0], SNAP_DISTANCE / view.scale) : null;
		current.points[0] = onRuler(current.points[0]);
		protractorRay =
			protractor && nearCenter(protractor, current.points[0], CENTER_SNAP_DISTANCE / view.scale)
				? { angle: null }
				: null;
		if (protractor && protractorRay)
			current.points[0] = {
				...current.points[0],
				x: protractor.cx,
				y: monster ? clampToBand(monster, protractor.cy, boardSize.h) : protractor.cy
			};
		if (mirrorN || kaleidoN) {
			const size = { w: canvas.width / dpr, h: canvas.height / dpr };
			current.mirror = kaleidoN
				? centeredKaleidoscope(kaleidoN, size)
				: centeredMirror(mirrorN!, size);
		}
		if (translucent(current) || whole(current.tool)) redraw();
		else segment(current, 0);
	}

	function makeShape(
		kind: ShapeKind,
		from: { x: number; y: number },
		to: { x: number; y: number }
	): Shape {
		return {
			shape: kind,
			color,
			filled,
			width: shapeWidth(size),
			...(isTranslucent(alpha) ? { alpha } : {}),
			...(lineStyle !== 'solid' ? { dash: lineStyle } : {}),
			...placement(kind, from, to)
		};
	}

	/** Smooth lines (hub-t27j.7): freehand only, so shapes, stamps, fill and text never see it. */
	let smoothOn = $state(false);
	let smoother: Smoother | null = null;

	function move(e: PointerEvent) {
		guard.see(e.pointerType); // a hovering pen is noticed before it touches
		if (zoomMove(e)) return;
		if (drop && e.pointerId === activeId) {
			drop = colorUnder(e);
			return;
		}
		if (lassoMode && (lassoLoop || lassoDrag)) return lassoMove(e);
		if (gesture) return moveGesture(e);
		if (e.pointerId === activeId && draft && shapeKind) {
			const p = sample(e);
			dragged = Math.max(dragged, Math.hypot(p.x - anchor.x, p.y - anchor.y));
			draft = makeShape(shapeKind, anchor, p);
			redraw();
			return;
		}
		if (e.pointerId !== activeId || !current) return;
		const events = e.getCoalescedEvents?.() ?? [];
		for (const c of events.length ? events : [e]) {
			const last = current.points[current.points.length - 1];
			const next = sample(c, last.w);
			const pt = smoother ? smoother.push(next) : next;
			if (!pt) continue;
			current.points.push(
				rulerEdge
					? onRuler(pt)
					: protractor && protractorRay
						? protractorPoint(protractor, protractorRay, pt)
						: pt
			);
			if (!translucent(current) && !whole(current.tool))
				segment(current, current.points.length - 1);
		}
		if (whole(current.tool)) scheduleWash();
		else if (translucent(current)) redraw();
	}

	/** A wash repaints the board, so coalesce a burst of pointer samples into one redraw per frame. */
	let washFrame = 0;
	function scheduleWash() {
		if (washFrame) return;
		washFrame = requestAnimationFrame(() => {
			washFrame = 0;
			redraw();
		});
	}

	function up(e: PointerEvent) {
		touches.delete(e.pointerId);
		if (drop && e.pointerId === activeId) return dropEnd(e);
		if (lassoLoop || lassoDrag) return lassoEnd(e);
		if (gesture) return endGesture(e);
		if (textTap && e.pointerId === activeId) {
			const at = textTap;
			textTap = null;
			activeId = -1;
			if (e.type === 'pointerup') openEditor(at, null);
			return;
		}
		if (e.pointerId === activeId && draft) {
			activeId = -1;
			// A plain tap that only dropped the previous selection does not place another shape.
			if (armed && dragged < SHAPE_MIN_DRAG) {
				draft = null;
				redraw();
				return;
			}
			strokes.push(draft);
			history = recordAdd(history, draft);
			selected = draft;
			recent = pushRecent(recent, draft.color);
			draft = null;
			syncSel();
			count = strokes.length;
			blank = isBlank(strokes);
			redraw();
			return;
		}
		if (e.pointerId !== activeId || !current) return;
		activeId = -1;
		const tail = smoother?.finish();
		smoother = null;
		if (tail) {
			current.points.push(tail);
			if (!translucent(current) && !whole(current.tool))
				segment(current, current.points.length - 1);
		}
		strokes.push(current);
		history = recordAdd(history, current);
		if (current.tool !== 'eraser') recent = pushRecent(recent, current.color);
		const snapped = snapOn && !textMode ? snapStroke(current) : null;
		current = null;
		if (washFrame) {
			// The last samples were still waiting for their frame: paint the finished wash now.
			cancelAnimationFrame(washFrame);
			washFrame = 0;
			redraw();
		}
		if (snapped) snapLast(snapped);
		count = strokes.length;
		syncLast();
		blank = isBlank(strokes);
	}

	/** Undo/redo stack for the whole board (see drawing-history.ts). */
	let history = $state.raw<History<DrawItem>>(emptyHistory());
	const undoable = $derived(canUndo(history) && (!monster || history.undo.length > monsterFloor));
	const redoable = $derived(canRedo(history));

	function startGame(turns: MonsterTurns) {
		commit();
		monster = startMonster(turns);
		monsterFloor = history.undo.length;
		bucket = textMode = false;
	}
	function nextMonsterTurn() {
		if (!monster) return;
		commit();
		monster = nextPlayer(monster);
		monsterFloor = history.undo.length;
		history = { ...history, redo: [] };
	}
	function revealMonsterGame() {
		if (!monster) return;
		commit();
		monster = revealMonster(monster);
	}
	/** True when anything differs from a fresh board, so Clear all is not greyed out for a page alone. */
	const dirty = $derived(count > 0 || page !== null || photoId !== null || bg !== null);
	let clearToast = $state(false);
	let toastTimer: ReturnType<typeof setTimeout> | undefined;
	function resetHistory() {
		history = emptyHistory();
		hideToast();
	}
	function hideToast() {
		clearTimeout(toastTimer);
		clearToast = false;
	}

	const boardNow = (): Board<DrawItem> => ({ items: [...strokes], page, photoId, bg, layers });

	/**
	 * Shape snapping (hub-cn7.21): swap the finished stroke for its clean shape as a second history
	 * step, so Undo (and the Keep my line chip, which is just that Undo) brings the raw line back.
	 */
	let snapOn = $state(false);
	/** The newest item's kind ('stroke' for ink), for tests and screen readers' sake. */
	let lastKind = $state('');
	const syncLast = () => {
		const l = strokes[strokes.length - 1];
		lastKind = !l ? '' : isShape(l) ? l.shape : 'stroke';
	};
	let snapEntry = $state.raw<Entry<DrawItem> | null>(null);
	let snapTimer: ReturnType<typeof setTimeout> | undefined;
	const keepChip = $derived(
		snapEntry !== null && history.undo[history.undo.length - 1] === snapEntry
	);
	function snapLast(shape: Shape) {
		const before = boardNow();
		strokes[strokes.length - 1] = shape;
		history = record(history, { type: 'replace', before, after: boardNow() });
		snapEntry = history.undo[history.undo.length - 1];
		clearTimeout(snapTimer);
		snapTimer = setTimeout(() => (snapEntry = null), KEEP_CHIP_MS);
		redraw();
	}

	/** Put a board on the canvases: ink, coloring page, photo, background and layers. */
	function showBoard(b: Board<DrawItem>) {
		lassoClear();
		strokes = [...b.items];
		count = strokes.length;
		syncLast();
		live?.sync(strokes, selected !== null);
		blank = isBlank(strokes);
		page = b.page as PageId | null;
		bg = b.bg;
		layers = b.layers;
		if (b.photoId !== photoId) {
			photoId = b.photoId;
			photoImg = null; // never show the other photo while this one loads
			photoSrc = '';
			loadPhoto();
		}
		drawLines();
		redraw();
		animKick();
	}

	function undo() {
		commit();
		hideToast();
		const step = historyUndo(history, boardNow());
		if (!step) return;
		history = step.history;
		showBoard(step.board);
	}

	function redo() {
		commit();
		hideToast();
		const step = redoStep(history, boardNow());
		if (!step) return;
		history = step.history;
		showBoard(step.board);
	}

	/** Clear all: a fresh board, no confirm. The toast (and plain Undo) bring the old one back. */
	function clear() {
		commit();
		const before = boardNow();
		if (isFreshBoard(before)) return;
		const after = clearAll<DrawItem>();
		history = record(history, { type: 'replace', before, after });
		showBoard(after);
		clearToast = true;
		clearTimeout(toastTimer);
		toastTimer = setTimeout(() => (clearToast = false), 6000);
	}

	/** A PNG data URL no larger than the note limit: scaled to 1024px, shrunk further if it still is not small. */
	function exportPng(): string {
		return stillFrame(exportPngNow);
	}
	function exportPngNow(max = NOTE_IMAGE_MAX_BYTES): string {
		let { width, height } = fitWithin(canvas.width, canvas.height);
		const out = document.createElement('canvas');
		let url = '';
		for (let i = 0; i < 8; i++) {
			out.width = width;
			out.height = height;
			const o = out.getContext('2d') as CanvasRenderingContext2D;
			o.fillStyle = token(bg ?? PAPER);
			o.fillRect(0, 0, width, height);
			if (photoId && layers.picture) o.drawImage(photoCanvas, 0, 0, width, height);
			if (layers.drawing) o.drawImage(canvas, 0, 0, width, height);
			if (layers.picture) o.drawImage(linesCanvas, 0, 0, width, height);
			url = out.toDataURL('image/png');
			if (dataUrlBytes(url) <= max) break;
			({ width, height } = fitWithin(width, height, Math.max(width, height) * 0.75));
		}
		return url;
	}

	/** Wiggle on: the still plus two jitter frames, each small (hub-t27j.21). Null when Wiggle is off. */
	function wiggleExport(): { image: string; frames: string[] } | null {
		if (!wiggleOn) return null;
		const save = wiggleVariant;
		try {
			const image = stillFrame(() => exportPngNow(NOTE_WIGGLE_MAX_BYTES));
			const frames: string[] = [];
			for (let v = 1; v < WIGGLE_VARIANTS; v++) {
				wiggleVariant = v;
				redraw();
				frames.push(exportPngNow(NOTE_WIGGLE_MAX_BYTES));
			}
			return { image, frames };
		} finally {
			wiggleVariant = save;
			redraw();
		}
	}

	function postAs(p: Member) {
		if (chooseFor === 'save') return saveAs(p.id);
		if (challenges.some((c) => c.memberId === p.id)) finishChallenge({ memberId: p.id });
		// A drawing made while the daily prompt is showing earns its star; the server decides.
		if (promptDate && prompt && !promptHidden)
			void fetch('/api/drawing-stars', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ memberId: p.id })
			}).catch(() => {});
		const w = wiggleExport();
		if (w) onpost(p.id, w.image, w.frames);
		else onpost(p.id, exportPng());
	}

	// Prompt stars + streak (hub-t27j.8): read when "Who drew it?" opens, shown beside each name.
	let starsOn = $state(false);
	let starInfo = $state<Record<string, StarInfo>>({});
	$effect(() => {
		if (!choosing || chooseFor === 'save') return;
		void fetch('/api/drawing-stars')
			.then(async (res) => {
				const body = res.ok ? await res.json() : null;
				starsOn = body?.enabled === true;
				starInfo = parseStarInfo(body);
			})
			.catch(() => {});
	});

	/** A small PNG for the My drawings list. */
	function thumbnail(): string {
		return stillFrame(thumbnailNow);
	}
	function thumbnailNow(): string {
		const { width, height } = fitWithin(canvas.width, canvas.height, 240);
		const out = document.createElement('canvas');
		out.width = width;
		out.height = height;
		const o = out.getContext('2d') as CanvasRenderingContext2D;
		o.fillStyle = token(bg ?? PAPER);
		o.fillRect(0, 0, width, height);
		if (photoId) o.drawImage(photoCanvas, 0, 0, width, height);
		o.drawImage(canvas, 0, 0, width, height);
		o.drawImage(linesCanvas, 0, 0, width, height);
		return out.toDataURL('image/png');
	}

	/** Keep the drawing for later. Shown as saved at once; the note changes only if the server refuses. */
	async function saveAs(memberId: string) {
		choosing = false;
		stopPlay();
		commit();
		const [first, ...rest] = flip
			? frameItems(storeFrame(flip, [...strokes], history))
			: [strokes as readonly DrawItem[]];
		const data = serializeDrawing(
			first,
			{ w: canvas.width / dpr, h: canvas.height / dpr },
			dpr,
			page,
			bg,
			photoId,
			rest,
			wiggleOn
		);
		if (!isSavedDrawing(data)) {
			note = 'Too many frames or too much drawing to keep. Take out a frame or some lines.';
			return;
		}
		note = 'Saved!';
		try {
			const res = await fetch('/api/drawings', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({
					memberId,
					id: saved && saved.memberId === memberId ? saved.id : undefined,
					data,
					thumb: thumbnail()
				})
			});
			if (!res.ok) throw new Error(String(res.status));
			const row: { id: string } = await res.json();
			saved = { id: row.id, memberId };
		} catch {
			note = 'Could not save. Try again, or delete an old drawing.';
		}
	}

	function save() {
		if (saved) void saveAs(saved.memberId);
		else {
			chooseFor = 'save';
			choosing = true;
		}
	}

	let printingSticker = $state(false);
	let printingSavedId = $state<string | null>(null);
	let savedStickerNote = $state('');

	async function printCurrentAsSticker() {
		if (printingSticker || blank || isDrawing(monster)) return;
		printingSticker = true;
		note = 'Printing sticker...';
		const owner = saved ? people.find((p) => p.id === saved?.memberId)?.name : undefined;
		const res = await printDrawingAsSticker(exportPng(), { authorName: owner, print: true });
		printingSticker = false;
		note = res.message;
	}

	async function renderSavedFullPng(row: SavedRow): Promise<string> {
		if (saved?.id === row.id) return exportPng();
		try {
			const res = await fetch(`/api/drawings/${row.id}`);
			const data: unknown = res.ok ? (await res.json()).data : null;
			const frames = loadFrames(data, { w: canvas.width / dpr, h: canvas.height / dpr });
			if (!frames?.[0]) return row.thumb;
			const full = document.createElement('canvas');
			full.width = canvas.width;
			full.height = canvas.height;
			paintOn(full.getContext('2d') as CanvasRenderingContext2D, frames[0]);
			const { width, height } = fitWithin(canvas.width, canvas.height);
			const out = document.createElement('canvas');
			out.width = width;
			out.height = height;
			const o = out.getContext('2d') as CanvasRenderingContext2D;
			o.fillStyle = token(savedBackground(data) ?? PAPER);
			o.fillRect(0, 0, width, height);
			o.drawImage(full, 0, 0, width, height);
			return out.toDataURL('image/png');
		} catch {
			return row.thumb;
		}
	}

	async function printSavedAsSticker(row: SavedRow) {
		if (printingSavedId) return;
		printingSavedId = row.id;
		savedStickerNote = `Printing ${row.memberName}'s drawing...`;
		const png = await renderSavedFullPng(row);
		const res = await printDrawingAsSticker(png, { authorName: row.memberName, print: true });
		printingSavedId = null;
		savedStickerNote = res.message;
	}

	async function browse() {
		browsing = true;
		note = '';
		savedStickerNote = '';
		try {
			const res = await fetch('/api/drawings');
			mine = res.ok ? await res.json() : [];
		} catch {
			mine = [];
		}
	}

	/** The saved drawing being replayed over the board (read-only: the board's own items are untouched). */
	let replaying = $state<DrawItem[] | null>(null);

	async function reopen(row: SavedRow, replay = false) {
		try {
			const res = await fetch(`/api/drawings/${row.id}`);
			const data: unknown = res.ok ? (await res.json()).data : null;
			const frames = loadFrames(data, { w: canvas.width / dpr, h: canvas.height / dpr });
			if (!frames) throw new Error('bad drawing');
			const items = frames[0];
			stopPlay();
			commit();
			resetHistory();
			monster = null; // opening a drawing ends any monster game, revealed or not
			flip = frames.length > 1 ? fromFrames(frames, 0) : null;
			flipOn = flip !== null;
			drawOnion();
			page = savedPage(data);
			bg = savedBackground(data);
			wiggleOn = savedWiggle(data);
			layers = ALL_VISIBLE;
			photoId = savedPhoto(data);
			photoImg = null;
			photoSrc = '';
			loadPhoto();
			drawLines();
			strokes = items;
			count = items.length;
			blank = isBlank(items);
			saved = { id: row.id, memberId: row.memberId };
			browsing = false;
			note = '';
			redraw();
			animKick();
			replaying = replay && items.length ? items : null;
			if (flip) refreshThumbs();
		} catch {
			note = 'Could not open that drawing.';
		}
	}

	async function remove(row: SavedRow) {
		mine = (mine ?? []).filter((r) => r.id !== row.id);
		if (saved?.id === row.id) saved = null;
		try {
			await fetch(`/api/drawings/${row.id}`, {
				method: 'DELETE',
				headers: { 'content-type': 'application/json' },
				body: '{}'
			});
		} catch {
			// The list refreshes next time it opens.
		}
	}

	// Daily prompt (hub-cn7.27): a random pick per device and household day that skips recent ones
	// (hub-2jx); Hide lasts until tomorrow. When Mac Studio AI is enabled (`drawing-ideas`),
	// Shuffle prefetches fresh AI ideas and Start it can generate bespoke vector starter sketches.
	let promptDate = $state<string | null>(null);
	let prompt = $state<string | null>(null);
	let promptHidden = $state(false);
	let aiPromptsAvailable = $state(false);
	let promptIsAi = $state(false);
	let shufflingAi = $state(false);
	let startingAi = $state(false);
	let aiPromptQueue: string[] = [];
	let aiSeen: string[] = [];
	let aiPrefetching = false;
	const hideKey = (date: string) => `drawing-prompt-hidden:${date}`;
	const MEMORY_KEY = 'drawing-prompt-memory';
	let promptMemory: PromptMemory | null = null;
	function choosePrompt(date: string, shuffle: boolean) {
		if (!promptMemory) {
			try {
				promptMemory = parsePromptMemory(JSON.parse(localStorage.getItem(MEMORY_KEY) ?? 'null'));
			} catch {
				// no storage or junk: start fresh
			}
		}
		promptMemory = nextPromptMemory(promptMemory, date, shuffle);
		prompt = promptMemory.prompt;
		promptIsAi = false;
		try {
			localStorage.setItem(MEMORY_KEY, JSON.stringify(promptMemory));
		} catch {
			// remembered for this visit only
		}
	}
	async function fetchAiPrompts(date: string): Promise<string[]> {
		try {
			const recent = [...(promptMemory?.recent ?? []).slice(-10), ...aiSeen.slice(-10)];
			const res = await fetch('/api/drawings/prompt-ai', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ action: 'shuffle', date, recent })
			});
			if (!res.ok) return [];
			const body = (await res.json()) as { available?: boolean; prompts?: string[] };
			if (!body.available || !Array.isArray(body.prompts)) return [];
			return body.prompts.filter((p) => !aiSeen.includes(p) && p !== prompt);
		} catch {
			return [];
		}
	}
	function prefetchAiPrompts(date: string) {
		if (!aiPromptsAvailable || aiPrefetching || aiPromptQueue.length >= 2) return;
		aiPrefetching = true;
		void fetchAiPrompts(date)
			.then((list) => {
				for (const p of list) if (!aiPromptQueue.includes(p)) aiPromptQueue.push(p);
			})
			.finally(() => (aiPrefetching = false));
	}
	async function shufflePrompt() {
		if (!promptDate) return;
		if (aiPromptsAvailable) {
			const buffered = aiPromptQueue.shift();
			if (buffered) {
				prompt = buffered;
				promptIsAi = true;
				aiSeen = [...aiSeen.slice(-19), buffered];
				prefetchAiPrompts(promptDate);
				return;
			}
			shufflingAi = true;
			const fresh = await fetchAiPrompts(promptDate);
			shufflingAi = false;
			if (fresh.length > 0) {
				const [first, ...rest] = fresh;
				prompt = first;
				promptIsAi = true;
				aiSeen = [...aiSeen.slice(-19), first];
				aiPromptQueue.push(...rest);
				return;
			}
		}
		choosePrompt(promptDate, true);
	}
	function loadPrompt() {
		void fetch('/api/settings/drawing-prompts')
			.then(async (res) => {
				const body = res.ok ? await res.json() : null;
				if (!body || body.enabled === false || typeof body.date !== 'string') return;
				aiPromptsAvailable = body.aiAvailable === true;
				try {
					promptHidden = localStorage.getItem(hideKey(body.date)) === '1';
				} catch {
					// no storage: the prompt just shows
				}
				choosePrompt(body.date, false);
				promptDate = body.date;
				if (aiPromptsAvailable && !promptHidden) prefetchAiPrompts(body.date);
			})
			.catch(() => {});
	}
	/**
	 * Start it (hub-585): puts a half-done starter sketch on the board as ordinary ink (one Undo step).
	 * Uses Mac Studio AI when enabled for bespoke sketches (falling back to built-in line art).
	 */
	let starters: typeof import('#lib/domain/drawing-starters.js') | null = null;
	let startersLoad: Promise<void> | null = null;
	function loadStarters(): Promise<void> {
		startersLoad ??= import('#lib/domain/drawing-starters.js').then(
			(m) => void (starters = m),
			() => void (startersLoad = null)
		);
		return startersLoad;
	}
	$effect(() => {
		if (prompt && !promptHidden && hasStarter(prompt)) void loadStarters();
	});
	function placeStarterItems(items: Stroke[]) {
		if (!items.length) return;
		selected = null;
		syncSel();
		strokes.push(...items);
		history = recordAdd(history, ...items);
		count = strokes.length;
		syncLast();
		blank = isBlank(strokes);
		redraw();
	}
	async function startPrompt(text: string) {
		const size = { w: canvas.width / dpr, h: canvas.height / dpr };
		if (aiPromptsAvailable) {
			startingAi = true;
			try {
				const res = await fetch('/api/drawings/prompt-ai', {
					method: 'POST',
					headers: { 'content-type': 'application/json' },
					body: JSON.stringify({ action: 'start', prompt: text })
				});
				if (res.ok) {
					const body = (await res.json()) as {
						available?: boolean;
						sketch?: import('#lib/domain/drawing-ai-starter.js').AiStarterSketch;
					};
					if (body.available && body.sketch) {
						const { aiStarterToStrokes } = await import('#lib/domain/drawing-ai-starter.js');
						const items = aiStarterToStrokes(body.sketch, size);
						if (items.length) {
							placeStarterItems(items);
							return;
						}
					}
				}
			} catch {
				// fall through to built-in starter sketch
			} finally {
				startingAi = false;
			}
		}
		if (!starters) await loadStarters();
		if (!starters) return;
		placeStarterItems(starters.starterStrokes(text, size));
	}
	// Grown-up challenges (hub-t27j.11): a kid's own prompt replaces the daily one until done or posted.
	let challenges = $state<Challenge[]>([]);
	let laterIds = $state<string[]>([]);
	const shownChallenges = $derived(
		visibleChallenges(challenges, people).filter((c) => !laterIds.includes(c.id))
	);
	function loadChallenges() {
		void fetch('/api/settings/drawing-challenges')
			.then(async (res) => {
				const body: unknown = res.ok ? await res.json() : null;
				if (Array.isArray(body)) challenges = body as Challenge[];
			})
			.catch(() => {});
	}
	/** Clears at once, then tells the server (a failure only means it shows again next time). */
	function finishChallenge(payload: { id: string } | { memberId: string }) {
		challenges =
			'id' in payload
				? challenges.filter((c) => c.id !== payload.id)
				: challenges.filter((c) => c.memberId !== payload.memberId);
		void fetch('/api/settings/drawing-challenges/done', {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify(payload)
		}).catch(() => {});
	}
	function hidePrompt() {
		promptHidden = true;
		try {
			if (promptDate) localStorage.setItem(hideKey(promptDate), '1');
		} catch {
			// hidden for this visit only
		}
	}

	onMount(() => {
		loadPrompt();
		loadChallenges();
		snapOn = loadSnapPref();
		smoothOn = loadSmoothPref();
		ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
		linesCtx = linesCanvas.getContext('2d') as CanvasRenderingContext2D;
		photoCtx = photoCanvas.getContext('2d') as CanvasRenderingContext2D;
		onionCtx = onionCanvas.getContext('2d') as CanvasRenderingContext2D;
		fit();
		// Text is drawn in the app font: measure and redraw once it is loaded, so the board matches.
		void document.fonts
			?.load(textFont(TEXT_SIZE_PX.medium, fontFamily()))
			.then(() => {
				redraw();
				syncSel();
			})
			.catch(() => {});
		const ro = new ResizeObserver(fit);
		ro.observe(holder);
		return () => {
			ro.disconnect();
			cancelAnimationFrame(playRaf);
			clearTimeout(toastTimer);
			live?.sync(strokes, false);
		};
	});

	/** True while the tools column shows the main tools (not a full sub-panel), so the pinned bars apply. */
	const mainTools = $derived(
		!choosing &&
			!pagePicking &&
			!guidePicking &&
			!layersPicking &&
			!photoPicking &&
			!bgPicking &&
			!browsing &&
			!artBook
	);

	/** The rail tool the current flags add up to; the options panel shows only its options. */
	const rail = $derived<RailTool>(
		dropper
			? 'pick'
			: lassoMode
				? 'lasso'
				: bucket
					? 'fill'
					: textMode
						? 'text'
						: shapeKind || shapePicking
							? 'shapes'
							: tool === 'eraser'
								? 'eraser'
								: tool === 'highlighter'
									? 'marker'
									: 'pen'
	);
	/** The open rail section (Paper, Magic, Together), or null for the tool's own options. Never changes the tool. */
	let section = $state<RailSection | null>(null);
	/** Open a section, or close it when tapped again; the active tool stays as it was. */
	function selectSection(x: RailSection) {
		if (choosing) return;
		if (section === x) {
			section = null;
			return;
		}
		picking = false;
		section = x;
	}
	/** Choose a rail tool: sets the same flags the old flat buttons did, and leaves any sub-panel. */
	function selectTool(t: RailTool) {
		if (choosing) return;
		// Tapping the active tool while a section is open just returns to the tool's options.
		if (section && t === rail && mainTools) {
			section = null;
			return;
		}
		section = null;
		// Tapping the active tool again keeps its work (a shape still selected); Shapes reopens its picker.
		if (t === rail && !picking && mainTools) {
			if (t === 'shapes') shapePicking = true;
			return;
		}
		commit();
		pagePicking =
			layersPicking =
			photoPicking =
			bgPicking =
			browsing =
			artBook =
			picking =
			guidePicking =
				false;
		shapePicking = t === 'shapes';
		if (t !== 'shapes') shapeKind = null;
		textMode = t === 'text';
		bucket = t === 'fill';
		dropper = t === 'pick';
		lassoMode = t === 'lasso';
		tool = t === 'eraser' ? 'eraser' : t === 'marker' ? 'highlighter' : 'pen';
	}
	/** Esc steps back one level: the open picker or panel first, then the board. */
	function onKey(e: KeyboardEvent) {
		if (e.key !== 'Escape' || e.defaultPrevented) return;
		// The text editor keeps its own meaning for Esc.
		if (editing) return;
		// A just-drawn shape stays selected: the first Esc lets go of it, like a paint app.
		if (selected) commit();
		else if (choosing) choosing = false;
		else if (pagePicking) pagePicking = false;
		else if (guidePicking) guidePicking = false;
		else if (layersPicking) layersPicking = false;
		else if (photoPicking) photoPicking = false;
		else if (bgPicking) bgPicking = false;
		else if (artBook) artBook = false;
		else if (browsing) browsing = false;
		else if (shapePicking) pickShape(null);
		else if (picking) picking = false;
		else {
			onclose();
			return;
		}
		e.preventDefault();
	}
</script>

<svelte:window onkeydown={onKey} />

<div
	class="fixed inset-0 z-50 flex flex-col gap-3 bg-surface p-4 landscape:flex-row"
	role="dialog"
	aria-modal="true"
	aria-label="Drawing board"
	data-testid="draw-sheet"
	data-no-swipe
>
	<LiveShare
		bind:this={live}
		status={liveStatus}
		join={liveJoin}
		size={() => ({ w: canvas.width / dpr, h: canvas.height / dpr })}
		dpr={() => dpr}
		onchange={redraw}
		onleave={liveLeft}
		onnote={(m) => (note = m)}
		ongame={(raw) => guessGame?.frame(raw)}
	/>
	<ToolRail active={rail} {section} onselect={selectTool} onsection={selectSection} />
	<div
		bind:this={holder}
		class="relative min-h-0 min-w-0 flex-1 overflow-hidden rounded-card border-2 border-line bg-draw-paper shadow-raised"
		style:background-color={bg ?? undefined}
		data-testid="draw-holder"
		data-bg={bg ?? ''}
	>
		<button
			type="button"
			class="absolute top-4 right-4 z-10 flex size-tap-kid items-center justify-center rounded-chip border-2 border-line bg-surface text-title font-extrabold shadow-raised transition-transform duration-75 active:scale-95"
			aria-label="Close drawing board"
			data-testid="draw-close"
			onclick={onclose}
		>
			<span aria-hidden="true">✕</span>
		</button>
		<div
			class="absolute inset-0 origin-top-left"
			style:transform={viewCss(view)}
			data-testid="draw-stack"
			data-scale={view.scale.toFixed(3)}
			data-pan="{view.x.toFixed(1)},{view.y.toFixed(1)}"
		>
			{#if replaying}
				<ReplayPlayer
					items={replaying}
					render={(list) => redraw(list)}
					compose={composeVideoFrame}
					boardSize={{ w: boardSize.w, h: boardSize.h }}
					ondone={() => {
						replaying = null;
						redraw();
					}}
				/>
			{/if}
			<canvas
				bind:this={photoCanvas}
				style:opacity={layers.picture ? undefined : 0}
				class="pointer-events-none absolute inset-0 size-full"
				aria-hidden="true"
				data-testid="draw-photo-layer"
			></canvas>
			<canvas
				bind:this={onionCanvas}
				class="pointer-events-none absolute inset-0 size-full opacity-30"
				aria-hidden="true"
				data-testid="draw-onion"
				data-onion={flipOn && onion && flip !== null && flip.current > 0}
			></canvas>
			<canvas
				bind:this={canvas}
				class="absolute inset-0 size-full touch-none"
				aria-label="Drawing canvas"
				data-testid="draw-canvas"
				data-blank={blank}
				data-page={page ?? ''}
				data-photo={photoId ?? ''}
				data-layer-drawing={layers.drawing}
				data-layer-picture={layers.picture}
				style:opacity={layers.drawing ? undefined : 0}
				data-strokes={count}
				data-wiggle={wiggleOn ? (wiggleMoving ? 'live' : 'still') : 'off'}
				data-last={lastKind}
				data-selected={sel !== null}
				data-lasso={lasso?.count ?? 0}
				data-animated={animated}
				data-lasso-frame={lasso
					? [lasso.frame.x, lasso.frame.y, lasso.frame.w, lasso.frame.h].map(Math.round).join(',')
					: ''}
				data-sel-rot={sel ? sel.rot.toFixed(3) : ''}
				onpointerdown={down}
				onpointermove={move}
				onpointerup={up}
				onpointercancel={up}
				onpointerenter={(e) => guard.see(e.pointerType)}
				oncontextmenu={(e) => e.preventDefault()}
			></canvas>
			<canvas
				bind:this={linesCanvas}
				style:opacity={layers.picture ? undefined : 0}
				class="pointer-events-none absolute inset-0 size-full"
				aria-hidden="true"
				data-testid="draw-lines"
			></canvas>
			{#if ruler}
				<RulerOverlay
					{ruler}
					toBoard={(x, y) => {
						const r = canvas.getBoundingClientRect();
						return { x: (x - r.left) / view.scale, y: (y - r.top) / view.scale };
					}}
					onchange={(r) => (ruler = clampRuler(r, boardSize))}
				/>
			{/if}
			{#if protractor}
				<ProtractorOverlay
					{protractor}
					toBoard={(x, y) => {
						const r = canvas.getBoundingClientRect();
						return { x: (x - r.left) / view.scale, y: (y - r.top) / view.scale };
					}}
					onchange={(p) => (protractor = clampProtractor(p, boardSize))}
				/>
			{/if}
			{#if mirrorN || kaleidoN}
				<svg
					class="pointer-events-none absolute inset-0 size-full text-ink-muted opacity-50"
					aria-hidden="true"
					data-testid="draw-mirror-guides"
				>
					{#each kaleidoN ? kaleidoscopeGuides(kaleidoN, boardSize) : mirrorGuides(mirrorN!, boardSize) as g, gi (gi)}
						<line
							x1={g.x1}
							y1={g.y1}
							x2={g.x2}
							y2={g.y2}
							stroke="currentColor"
							stroke-width="2"
							stroke-dasharray="8 8"
						/>
					{/each}
				</svg>
			{/if}
			{#if guide}
				<svg
					viewBox="0 0 1000 700"
					class="pointer-events-none absolute inset-0 size-full text-ink-muted"
					aria-hidden="true"
					data-testid="draw-guide-layer"
					data-step={guide.step}
				>
					{#each guideLayers(guide.steps, guide.step) as l, li (li)}
						<path
							d={l.d}
							fill="none"
							stroke="currentColor"
							stroke-width="8"
							stroke-linecap="round"
							stroke-linejoin="round"
							opacity={l.current ? 0.6 : 0.25}
						/>
					{/each}
				</svg>
			{/if}
			{#if monster}
				<MonsterOverlay game={monster} height={boardSize.h} />
			{/if}
			{#if sel}
				<svg class="pointer-events-none absolute inset-0 size-full" aria-hidden="true">
					<polygon
						points={sel.corners}
						class="fill-none stroke-accent"
						stroke-width="3"
						stroke-dasharray="10 8"
					/>
				</svg>
			{/if}
			{#if lasso || lassoLoop}
				<svg class="pointer-events-none absolute inset-0 size-full" aria-hidden="true">
					{#if lasso}
						<rect
							x={lasso.frame.x}
							y={lasso.frame.y}
							width={lasso.frame.w}
							height={lasso.frame.h}
							class="fill-none stroke-accent"
							stroke-width="3"
							stroke-dasharray="10 8"
							data-testid="draw-lasso-box"
						/>
					{/if}
					{#if lassoLoop}
						<polyline
							points={lassoLoop.map((p) => `${p.x},${p.y}`).join(' ')}
							class="fill-none stroke-accent"
							stroke-width="3"
							stroke-dasharray="6 8"
						/>
					{/if}
				</svg>
			{/if}
			{#if editing}
				<TextEditor
					x={editing.x}
					y={editing.y}
					size={editing.size}
					color={editing.color}
					rot={editing.rot}
					box={editing.box}
					bind:value={editing.value}
					onfinish={finishText}
				/>
			{/if}
		</div>
		{#if playing}
			<button
				type="button"
				class="absolute inset-0 z-10 size-full cursor-pointer"
				aria-label="Stop"
				data-testid="flip-stop"
				onclick={stopPlay}
			></button>
		{/if}
		{#if drop}
			<EyedropperPreview x={drop.x} y={drop.y} color={drop.color} />
		{/if}
		{#if sel}
			{#each [{ kind: 'resize', label: 'Resize', glyph: '⤡', at: sel.resize }, { kind: 'rotate', label: 'Turn', glyph: '↻', at: sel.rotate }] as h (h.kind)}
				<button
					type="button"
					class="absolute flex size-tap-kid -translate-x-1/2 -translate-y-1/2 touch-none items-center justify-center"
					style:left="{toScreen(view, h.at).x}px"
					style:top="{toScreen(view, h.at).y}px"
					aria-label={h.label}
					data-testid="draw-handle"
					data-handle={h.kind}
					onpointerdown={(e) =>
						startGesture(h.kind === 'resize' ? 'resize' : 'rotate', e, e.currentTarget)}
					onpointermove={moveGesture}
					onpointerup={endGesture}
					onpointercancel={endGesture}
				>
					<span
						class="flex size-12 items-center justify-center rounded-full border-2 border-accent bg-surface text-body font-extrabold"
						aria-hidden="true">{h.glyph}</span
					>
				</button>
			{/each}
		{/if}
		{#if lasso && !lassoLoop}
			<button
				type="button"
				class="absolute flex size-tap-kid -translate-x-1/2 -translate-y-1/2 touch-none items-center justify-center"
				style:left="{toScreen(view, lasso.handle).x}px"
				style:top="{toScreen(view, lasso.handle).y}px"
				aria-label="Resize"
				data-testid="draw-lasso-resize"
				onpointerdown={(e) => lassoStart('resize', e, e.currentTarget)}
				onpointermove={lassoMove}
				onpointerup={lassoEnd}
				onpointercancel={lassoEnd}
			>
				<span
					class="flex size-12 items-center justify-center rounded-full border-2 border-accent bg-surface text-body font-extrabold"
					aria-hidden="true">⤡</span
				>
			</button>
		{/if}
		{#if keepChip}
			<button
				type="button"
				class="{btn} absolute bottom-4 left-1/2 -translate-x-1/2 border-accent bg-surface shadow-raised"
				data-testid="draw-keep-line"
				onclick={undo}>Keep my line</button
			>
		{/if}
		{#if clearToast}
			<button
				type="button"
				class="{btn} absolute bottom-4 left-1/2 -translate-x-1/2 border-accent bg-surface shadow-raised"
				data-testid="draw-undo-clear"
				onclick={undo}>Undo clear</button
			>
		{/if}
	</div>

	<div
		class="flex min-h-0 flex-wrap content-start gap-3 overflow-y-auto portrait:h-1/3 portrait:shrink-0 landscape:w-1/4"
		data-testid="draw-panel"
	>
		{#if mainTools}
			<div
				class="sticky top-0 z-10 flex w-full flex-col gap-2 bg-surface pb-2"
				data-testid="draw-topbar"
			>
				<div class="grid w-full grid-cols-3 gap-2">
					{#each [{ id: 'draw-undo', label: 'Undo', disabled: !undoable, onclick: undo, icon: 'M9 14L4 9l5-5M4 9h10.5a5.5 5.5 0 0 1 0 11H11' }, { id: 'draw-redo', label: 'Redo', disabled: !redoable, onclick: redo, icon: 'M15 14l5-5-5-5M20 9H9.5a5.5 5.5 0 0 0 0 11H13' }, { id: 'draw-fit', label: 'Fit', disabled: isFit(view), onclick: () => (view = FIT), icon: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5' }] as act (act.id)}
						<button
							type="button"
							class="flex min-h-tap-kid min-w-tap-kid flex-col items-center justify-center gap-1 rounded-control border-2 border-line bg-surface px-2 text-caption font-extrabold transition-transform duration-75 active:scale-95 disabled:opacity-40"
							disabled={act.disabled}
							data-testid={act.id}
							onclick={act.onclick}
						>
							<svg
								viewBox="0 0 24 24"
								class="size-6"
								fill="none"
								stroke="currentColor"
								stroke-width="2.2"
								stroke-linecap="round"
								stroke-linejoin="round"
								aria-hidden="true"><path d={act.icon} /></svg
							>
							<span>{act.label}</span>
						</button>
					{/each}
				</div>
				{#if monster}
					<MonsterBar
						game={monster}
						onnext={nextMonsterTurn}
						onreveal={revealMonsterGame}
						onend={() => (monster = null)}
					/>
				{/if}
			</div>
		{/if}
		<GuessGame
			bind:this={guessGame}
			ids={() => live?.ids() ?? null}
			{people}
			active={liveStatus.active}
			showStart={section === 'together'}
			onnote={(m) => (note = m)}
		/>
		{#each shownChallenges as c (c.id)}
			<ChallengeBanner
				name={people.find((p) => p.id === c.memberId)?.name ?? ''}
				text={c.text}
				ondone={() => finishChallenge({ id: c.id })}
				onlater={() => (laterIds = [...laterIds, c.id])}
			/>
		{/each}
		{#if promptDate && prompt && !promptHidden && !shownChallenges.length}
			{@const shown = prompt}
			<PromptBanner
				prompt={shown}
				ai={promptIsAi}
				starting={startingAi}
				shuffling={shufflingAi}
				onstart={hasStarter(shown) || aiPromptsAvailable ? () => void startPrompt(shown) : null}
				onshuffle={() => void shufflePrompt()}
				ondismiss={hidePrompt}
			/>
		{/if}
		{#if guide}
			<GuideBar
				title={GUIDE_LABELS[guide.id]}
				label={stepLabel(guide.step, guide.steps.length)}
				first={guide.step === 0}
				last={isLastStep(guide.step, guide.steps.length)}
				onback={() => guide && (guide.step = prevStep(guide.step, guide.steps.length))}
				onnext={() => guide && (guide.step = nextStep(guide.step, guide.steps.length))}
				ondone={() => (guide = null)}
			/>
		{/if}
		{#if choosing}
			<p class="w-full text-body font-extrabold">Who drew it?</p>
			<div class="flex flex-wrap gap-3" data-testid="draw-authors">
				{#each people as p (p.id)}
					<button
						type="button"
						class="flex min-h-tap-kid items-center gap-3 rounded-control border-2 border-line bg-surface-raised px-3 text-body font-extrabold active:scale-95"
						data-testid="draw-author"
						onclick={() => postAs(p)}
					>
						<MemberAvatar name={p.name} color={memberColor(p.color)} avatar={p.avatar} size="kid" />
						<span class="flex flex-col items-start">
							<span>{p.name}</span>
							{#if starsOn && chooseFor !== 'save'}
								{@const hint = starHint(starInfo[p.id], !!promptDate && !!prompt && !promptHidden)}
								{#if hint}<span class="text-body text-ink-muted" data-testid="draw-author-hint"
										>{hint}</span
									>{/if}
							{/if}
						</span>
					</button>
				{/each}
			</div>
			<Button variant="ghost" onclick={() => (choosing = false)} data-testid="draw-back"
				>Back</Button
			>
		{:else if guidePicking}
			<GuidePicker onpick={(id) => void pickGuide(id)} onback={() => (guidePicking = false)} />
		{:else if pagePicking}
			<PagePicker {page} onpick={pickPage} onback={() => (pagePicking = false)} />
		{:else if layersPicking}
			<p class="w-full text-body font-extrabold">Layers</p>
			<p class="w-full text-body text-ink-muted">Top to bottom. Tap one to show or hide it.</p>
			<div class="flex w-full flex-col gap-3" role="group" aria-label="Layers">
				{#each layersFor(hasPicture) as l (l)}
					<button
						type="button"
						class="{btn} justify-between gap-3 {layers[l]
							? 'border-accent bg-accent-soft'
							: 'border-line bg-surface'}"
						aria-pressed={layers[l]}
						data-testid="draw-layer"
						data-layer={l}
						onclick={() => (layers = toggleLayer(layers, l))}
					>
						<span>{layerName(l)}</span>
						<span>{layers[l] ? 'Showing' : 'Hidden'}</span>
					</button>
				{/each}
				<p class="text-body text-ink-muted">The background color is always under them.</p>
			</div>
			<Button
				variant="ghost"
				onclick={() => (layersPicking = false)}
				data-testid="draw-layers-close">Back</Button
			>
		{:else if photoPicking}
			<PhotoPicker {photos} {photoId} onpick={pickPhoto} onback={() => (photoPicking = false)} />
		{:else if bgPicking}
			<p class="w-full text-body font-extrabold">Background color</p>
			<button
				type="button"
				class="{btn} w-full {bg === null
					? 'border-accent bg-accent-soft'
					: 'border-line bg-draw-paper'}"
				aria-pressed={bg === null}
				data-testid="draw-bg-paper"
				onclick={() => pickBg(null)}>Paper</button
			>
			<div
				class="flex flex-wrap gap-3"
				role="group"
				aria-label="Background colors"
				data-testid="draw-bg-grid"
			>
				{#each PALETTE as c (c)}
					<button
						type="button"
						class="size-tap-kid rounded-chip border-4 {bg === c ? 'border-accent' : 'border-line'}"
						style:background-color={c}
						aria-label="Background color"
						aria-pressed={bg === c}
						data-testid="draw-bg-color"
						onclick={() => pickBg(c)}
					></button>
				{/each}
			</div>
			<Button variant="ghost" onclick={() => (bgPicking = false)} data-testid="draw-bg-close"
				>Back</Button
			>
		{:else if artBook}
			<ArtBook {people} {stickersConfigured} onback={() => (artBook = false)} />
		{:else if browsing}
			<DrawingBrowser
				{mine}
				{stickersConfigured}
				printingStickerId={printingSavedId}
				stickerNote={savedStickerNote}
				onopen={reopen}
				onprintsticker={(row) => void printSavedAsSticker(row)}
				ondelete={remove}
				onback={() => (browsing = false)}
				onartbook={() => (artBook = true)}
			/>
		{:else}
			{#if flipOn && flip}
				<FlipbookStrip
					{thumbs}
					current={flip.current}
					{onion}
					canAdd={canAdd(flip)}
					canDelete={canDelete(flip)}
					{playing}
					{speed}
					onplay={startPlay}
					onspeed={() => (speed = nextSpeed(speed))}
					onselect={(i) => frameOp((fb) => selectFrame(fb, i))}
					onadd={() => frameOp(addBlank)}
					oncopy={() => frameOp(duplicate)}
					ondelete={() => frameOp(removeCurrent)}
					onmove={(step) => frameOp((fb) => moveCurrent(fb, step))}
					ononion={() => {
						onion = !onion;
						drawOnion();
					}}
				/>
			{/if}
			{#if picking}
				<p class="w-full text-body font-extrabold">Pick a color</p>
				<div
					class="flex flex-wrap gap-3"
					role="group"
					aria-label="All colors"
					data-testid="draw-grid"
				>
					{#each PALETTE as c (c)}
						<button
							type="button"
							class="size-tap-kid rounded-chip border-4 {color === c && tool !== 'eraser'
								? 'border-accent'
								: 'border-line'}"
							style:background-color={c}
							aria-label="Color"
							data-testid="draw-grid-color"
							onclick={() => pick(c)}
						></button>
					{/each}
				</div>
				<Button variant="ghost" onclick={() => (picking = false)} data-testid="draw-grid-close"
					>Back</Button
				>
			{:else if section}
				{#if section === 'paper'}
					<p class="w-full text-body font-extrabold" data-testid="draw-options-title">Paper</p>
					<button
						type="button"
						class="{btn} {page ? 'border-accent bg-accent-soft' : 'border-line bg-surface'}"
						aria-pressed={page !== null}
						data-testid="draw-pages-open"
						onclick={() => (pagePicking = true)}>{page ? pageLabel(page) : 'Coloring pages'}</button
					>
					<button
						type="button"
						class="{btn} {photoId ? 'border-accent bg-accent-soft' : 'border-line bg-surface'}"
						aria-pressed={photoId !== null}
						data-testid="draw-photo-open"
						onclick={openPhotos}>Photo</button
					>
					<button
						type="button"
						class="{btn} {bg ? 'border-accent bg-accent-soft' : 'border-line bg-surface'}"
						aria-pressed={bg !== null}
						data-testid="draw-bg-open"
						onclick={() => (bgPicking = true)}>Background</button
					>
					<button
						type="button"
						class="{btn} {!layers.drawing || !layers.picture
							? 'border-accent bg-accent-soft'
							: 'border-line bg-surface'}"
						data-testid="draw-layers-open"
						onclick={() => (layersPicking = true)}>Layers</button
					>
					<button
						type="button"
						class="{btn} border-line bg-surface"
						disabled={!dirty || liveStatus.active || isDrawing(monster)}
						data-testid="draw-clear"
						onclick={clear}>Clear all</button
					>
				{:else if section === 'magic'}
					<p class="w-full text-body font-extrabold" data-testid="draw-options-title">Magic</p>
					<button
						type="button"
						class="{btn} {mirrorN ? 'border-accent bg-accent-soft' : 'border-line bg-surface'}"
						aria-pressed={mirrorN !== null}
						data-testid="draw-mirror"
						data-mirror={mirrorN ?? 0}
						onclick={() => {
							commit();
							mirrorN = nextMirror(mirrorN);
							kaleidoN = null;
						}}>Mirror: {mirrorLabel(mirrorN)}</button
					>
					<button
						type="button"
						class="{btn} {ruler ? 'border-accent bg-accent-soft' : 'border-line bg-surface'}"
						aria-pressed={ruler !== null}
						data-testid="draw-ruler-toggle"
						onclick={() => {
							commit();
							ruler = ruler ? null : defaultRuler(boardSize);
							protractor = null;
						}}>Ruler: {ruler ? 'On' : 'Off'}</button
					>
					<button
						type="button"
						class="{btn} {protractor ? 'border-accent bg-accent-soft' : 'border-line bg-surface'}"
						aria-pressed={protractor !== null}
						data-testid="draw-protractor-toggle"
						onclick={() => {
							commit();
							protractor = protractor ? null : defaultProtractor(boardSize);
							ruler = null;
						}}>Protractor: {protractor ? 'On' : 'Off'}</button
					>
					<button
						type="button"
						class="{btn} {kaleidoN ? 'border-accent bg-accent-soft' : 'border-line bg-surface'}"
						aria-pressed={kaleidoN !== null}
						data-testid="draw-kaleido"
						data-kaleido={kaleidoN ?? 0}
						onclick={() => {
							commit();
							kaleidoN = nextKaleidoscope(kaleidoN);
							mirrorN = null;
						}}>Kaleidoscope: {kaleidoscopeLabel(kaleidoN)}</button
					>
					<button
						type="button"
						class="{btn} {monster ? 'border-accent bg-accent-soft' : 'border-line bg-surface'}"
						aria-pressed={monster !== null}
						disabled={monster !== null || liveStatus.active || !blank}
						data-testid="draw-monster"
						onclick={() => startGame(3)}>Monster game</button
					>
					<button
						type="button"
						class="{btn} border-line bg-surface"
						disabled={monster !== null || liveStatus.active || !blank}
						data-testid="draw-monster-feet"
						onclick={() => startGame(4)}>Monster with feet</button
					>
					<button
						type="button"
						class="{btn} {guide ? 'border-accent bg-accent-soft' : 'border-line bg-surface'}"
						aria-pressed={guide !== null}
						data-testid="draw-guide-open"
						onclick={() => (guidePicking = true)}>How to draw</button
					>
					<button
						type="button"
						class="{btn} {wiggleOn ? 'border-accent bg-accent-soft' : 'border-line bg-surface'}"
						aria-pressed={wiggleOn}
						data-testid="draw-wiggle"
						onclick={() => (wiggleOn = !wiggleOn)}>Wiggle</button
					>
					<button
						type="button"
						class="{btn} {flipOn ? 'border-accent bg-accent-soft' : 'border-line bg-surface'}"
						aria-pressed={flipOn}
						data-testid="draw-flipbook"
						onclick={toggleFlip}>Flipbook</button
					>
				{:else}
					<p class="w-full text-body font-extrabold" data-testid="draw-options-title">Together</p>
					<LiveChips
						active={liveStatus.active}
						online={liveStatus.online}
						busy={liveStatus.busy}
						onstart={() => live?.start()}
						onstop={() => live?.end()}
						{btn}
					/>
				{/if}
			{:else}
				{#if rail !== 'shapes'}
					<p class="w-full text-body font-extrabold" data-testid="draw-options-title">
						{RAIL_TOOLS.find((t) => t.id === rail)?.label}
					</p>
				{/if}
				{#if rail === 'pen'}
					<div class="flex flex-wrap gap-3" role="group" aria-label="Brush">
						{#each BRUSH_TOOLS as b (b)}
							<button
								type="button"
								class="{btn} {tool === b
									? 'border-accent bg-accent-soft'
									: 'border-line bg-surface'}"
								aria-pressed={tool === b}
								data-testid="draw-brush-{b}"
								onclick={() => {
									commit();
									shapeKind = null;
									bucket = false;
									dropper = false;
									tool = tool === b ? 'pen' : b;
								}}>{BRUSHES[b].label}</button
							>
						{/each}
					</div>
				{:else if rail === 'shapes'}
					{#if shapePicking || !shapeKind}
						<ShapePicker
							{filled}
							{lineStyle}
							{shapeKind}
							onfill={(f) => {
								filled = f;
								restyle({ filled: f });
							}}
							onlinestyle={(v) => {
								lineStyle = v;
								restyle({ dash: v === 'solid' ? null : v });
							}}
							onpick={pickShape}
						/>
					{:else}
						<p class="w-full text-body font-extrabold">{SHAPE_LABELS[shapeKind]}</p>
						<div class="flex w-full flex-wrap gap-2">
							<button
								type="button"
								class="{btn} flex-1 border-line bg-surface"
								data-testid="draw-shape-change"
								onclick={() => (shapePicking = true)}>Change shape</button
							>
							{#if sel}
								<button
									type="button"
									class="{btn} border-accent bg-accent-soft"
									data-testid="draw-duplicate"
									onclick={duplicateSelected}>Duplicate</button
								>
								<button
									type="button"
									class="{btn} border-line bg-surface text-danger"
									data-testid="draw-delete-selected"
									onclick={deleteSelected}>Delete</button
								>
							{/if}
						</div>
						<div class="flex flex-wrap gap-3" role="group" aria-label="Fill">
							{#each [false, true] as f (f)}
								<button
									type="button"
									class="{btn} {filled === f
										? 'border-accent bg-accent-soft'
										: 'border-line bg-surface'}"
									aria-pressed={filled === f}
									data-testid="draw-fill"
									data-filled={f}
									onclick={() => {
										filled = f;
										restyle({ filled: f });
									}}>{f ? 'Filled' : 'Outline'}</button
								>
							{/each}
						</div>
						<LineStylePicker
							value={lineStyle}
							onpick={(v) => {
								lineStyle = v;
								restyle({ dash: v === 'solid' ? null : v });
							}}
						/>
					{/if}
				{:else if rail === 'text'}
					<TextPanel
						size={textSize}
						editing={editing !== null}
						onsize={setTextSize}
						ondone={() => finishText(editing?.value ?? '')}
					/>
					{#if sel}
						<div class="flex w-full flex-wrap gap-2">
							<button
								type="button"
								class="{btn} flex-1 border-accent bg-accent-soft"
								data-testid="draw-duplicate"
								onclick={duplicateSelected}>Duplicate</button
							>
							<button
								type="button"
								class="{btn} flex-1 border-line bg-surface text-danger"
								data-testid="draw-delete-selected"
								onclick={deleteSelected}>Delete</button
							>
						</div>
					{/if}
				{:else if rail === 'fill'}
					<FillStylePicker
						value={fillStyle}
						onpick={(v) => (fillStyle = v)}
						{gradEnd}
						onend={(c) => (gradEnd = c)}
					/>
				{:else if rail === 'pick'}
					<p class="w-full text-body text-ink-muted">Tap the drawing to pick a color.</p>
				{:else if rail === 'lasso'}
					<p class="w-full text-body text-ink-muted">
						Draw a loop around your lines, then drag them, pull the corner to resize, or make them
						move.
					</p>
					<button
						type="button"
						class="{btn} border-line bg-surface"
						disabled={!lasso}
						data-testid="draw-lasso-copy"
						onclick={lassoCopy}>Copy</button
					>
					{#if lasso}
						{#each MOTIONS as m (m)}
							<button
								type="button"
								class="{btn} border-line bg-surface capitalize"
								data-testid="draw-motion-{m}"
								onclick={() => lassoMotion(m)}>{m}</button
							>
						{/each}
						<button
							type="button"
							class="{btn} border-line bg-surface"
							data-testid="draw-motion-stop"
							onclick={() => lassoMotion(null)}>Stop</button
						>
					{/if}
				{/if}
				{#if rail !== 'pick' && rail !== 'lasso'}
					<ColorSizePanel
						{color}
						eraser={rail === 'eraser'}
						{recent}
						{alpha}
						{size}
						colors={rail !== 'eraser'}
						opacity={rail === 'pen' || rail === 'shapes'}
						sizes={rail !== 'fill' && rail !== 'text'}
						onpick={pick}
						onmore={() => (picking = true)}
						onalpha={(a) => {
							alpha = a;
							restyle({ alpha: a });
						}}
						onsize={(b) => {
							size = b;
							restyle({ width: shapeWidth(b) });
						}}
					/>
				{/if}
				{#if rail === 'pen'}
					<button
						type="button"
						class="{btn} {snapOn ? 'border-accent bg-accent-soft' : 'border-line bg-surface'}"
						aria-pressed={snapOn}
						data-testid="draw-snap"
						onclick={() => {
							commit();
							snapOn = !snapOn;
							saveSnapPref(snapOn);
						}}>Snap shapes: {snapOn ? 'On' : 'Off'}</button
					>
					<button
						type="button"
						class="{btn} {smoothOn ? 'border-accent bg-accent-soft' : 'border-line bg-surface'}"
						aria-pressed={smoothOn}
						data-testid="draw-smooth"
						onclick={() => {
							commit();
							smoothOn = !smoothOn;
							saveSmoothPref(smoothOn);
						}}>Smooth lines: {smoothOn ? 'On' : 'Off'}</button
					>
				{/if}
			{/if}
		{/if}
		{#if mainTools}
			<div
				class="sticky bottom-0 z-10 mt-auto flex w-full flex-col gap-2 bg-surface pt-2"
				data-testid="draw-bottombar"
			>
				<div class="flex w-full gap-2">
					<button
						type="button"
						class="{btn} flex-1 border-line bg-surface px-3 text-caption"
						data-testid="draw-browse"
						onclick={browse}>My drawings</button
					>
					<button
						type="button"
						class="{btn} flex-1 border-line bg-surface px-3 text-caption"
						disabled={blank || isDrawing(monster)}
						data-testid="draw-save"
						onclick={save}>Save</button
					>
					{#if stickersConfigured}
						<button
							type="button"
							class="{btn} flex-1 border-line bg-surface px-3 text-caption"
							disabled={blank || isDrawing(monster) || printingSticker}
							data-testid="draw-print-sticker"
							onclick={() => void printCurrentAsSticker()}
						>
							{printingSticker ? 'Printing...' : 'Sticker'}
						</button>
					{/if}
				</div>
				{#if note}
					<p class="w-full text-caption font-extrabold" role="status" data-testid="draw-note">
						{note}
					</p>
				{/if}
				<Button
					size="kid"
					class="w-full"
					disabled={blank || isDrawing(monster)}
					onclick={() => {
						chooseFor = 'post';
						choosing = true;
					}}
					data-testid="draw-post"
				>
					Post to the board
				</Button>
			</div>
		{/if}
	</div>
</div>
