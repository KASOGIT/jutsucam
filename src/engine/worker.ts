import { FaceLandmarker, FilesetResolver, HandLandmarker, ImageSegmenter, type NormalizedLandmark } from "@mediapipe/tasks-vision";
import { type Anchor, createAnchorSmoother, createBladeAnchor, type Point, createBladeController, type BladeStep, type Spark, sparkTail, spawnSparks } from "../core/blade";
import { bladeBolt, BOLT_FLOATS, BOLT_SLOTS, boltLife, boltSlot, faceLight, forward, strikeBolt, strikeLife } from "../core/boltShape";
import { createThrowCharge, pointingDir, throwSparks } from "../core/bladeThrow";
import type { PlateReply } from "../core/capturePanel";
import { createEffectController, type Effect } from "../core/effectController";
import { applyGain, backgroundGain, backgroundGainGrid, createGainGrid, createGainTracker, easeGrid, smoothMask, type Gain } from "../core/plateMatch";
import { lightningBolts, lightningFrame, lightningOrigins, type Bolt } from "../core/lightning";
import { canSpawnCrows, CROW_COUNT, crowTrail, sampleMaskPoints, spawnCrows, type Crow, type CrowFrame } from "../core/crows";
import { FEATHER_COUNT, featherBirths, featherFrame, spawnFeathers, type Feather } from "../core/feathers";
import { applyJutsu, cueVolume, DEFAULT_SETTINGS, type JutsuId, type Settings } from "../core/settings";
import type { SoundCue } from "../core/crowSound";
import { activeJutsu, canStart, CLONE_TONE, cloneLayout, cloneRect, cloneShadow, createCloneController, cutoutAlpha, followLayout, personBox, steadyBox, pickDelayed, type Box, type CloneStep, type CloneTransform, type Rect } from "../core/clones";
import { CHARM_PINK, charmBox, cloudBands, type Heart, heartFrame, spawnHeart } from "../core/charm";
import { puffFrame, spawnPuff, type PuffParticle } from "../core/smoke";
import { createSubstitutionController, landingDust, logDrop, logLayout, LAND_MS, logLift, logLight, logShadow, logSquash, type LogLight, type LogRect, type SubstitutionStep } from "../core/substitution";
import { type Aim, autoEndMs, breathFire, burstFrame, type CastMode, castMode, createFireballController, detachedBall, edgePoint, type Ember, emberFrame, fireballBall, type FireballStep, headAim, launchPoint, mouthAnchor } from "../core/fireball";
import { drawLog } from "./logSprite";
import { createFpsCounter, irisGlow } from "../core/glow";
import { createTomoeSpin, irisSpecular, pinwheelBlades, type SharinganEye, sharinganEyes, spinRate, TOMOE_RING, tomoePoints } from "../core/sharingan";
import { blurAlpha, createDissolveLock, dilateMask, dissolveAlpha, dissolveTimes, distanceInside, EMBER, emberAt, eyeReach, frontPassS, maxDepth, noiseField, REVEAL, revealBytes, revealFront, timeAt } from "../core/dissolve";
import { plateFits, revealPlan } from "../core/reveal";
import { createPlateStore, type Plate } from "../core/plateStore";
import { createSignSealDetector, type SignSample } from "../core/signSeal";
import { letterboxSize, signName, YOLOX_SIZE } from "../core/yolox";
import { createVanishStateMachine, type VanishState } from "../core/vanishStateMachine";
import { convexHull, createDustCubeController, type Shard, shardFrame, shatterShards, CUBE_EDGES, cubeTarget, cubeVertices, DUST_MS, dustAlpha, dustBusy, type DustCubeStep, dustTimes, type Mote, MOTE_MS, moteColor, moteFrame, pathMask, SHARDS_PER_EDGE, SHATTER_MS, sparkleFrame, spawnMotes, throwAnchor, voidBytes } from "../core/dustCube";
import { mulberry32 } from "../core/random";
import { beadChain, cornerArm, veilTopEdge, armJoints, armShoulders, createReaperController, hairStrand, handGrip, HOOD_WIDTH, reaperAnchors, reaperLights, type ReaperAnchors, type ReaperStep, soulPoint, soulScale, veilCorners, wispStrands } from "../core/reaper";
import { createVortexController, maskOutline, pickPivot, type Pivot, spiralPoints, vortexParams, type VortexStep } from "../core/vortex";
import { cloudSpots, createHologramController, edgeBand, edgeMorph, holoBytes, holoGlitch, type HologramStep, holoSweep, landmarkBox, smoothBox } from "../core/hologram";
import { backdropPlan, type BackdropPlan, coverCrop, dataUrlBytes } from "../core/background";
import { BACKGROUND, SETTINGS, CONNECT, packFrame, unpackFrame, type EngineMessage, type SignerReply, type SignerRequest, type TransportMode, PLATE_CAPTURE, PLATE_STATUS, type PlateRequest, type PlateWorkerReply, GESTURE_STATUS, GESTURE_RECORD, GESTURE_ADD_STEP, GESTURE_DELETE, type GestureInfo, type GestureReply, type GestureRequest, type GestureWorkerReply, type StatusWorkerMessage } from "./protocol";
import { idbGestureStore, idbPlateBackend } from "./idbPlateBackend";
import { addStepError, createCountHistory, createGestureDetector, createRecorder, isRecordedJutsu, normalizePose, pickSeal, poseDistance, samePose, withoutGesture, withStep, type RecordedJutsu, type Recordings, type RecordStep } from "../core/gesture";
import { CROW_FLOATS, createCompositor, type Compositor, type DustFrame, type HeartDraw, type OniPose } from "./compositor";
import { compositePlan } from "../core/compositePlan";
import { FIRE_FLOATS, FIRE_KIND, fireActive, type FireLight, fireLight, shockRing, streamBalls } from "../core/fireShape";
import { emissiveSize, IDENTITY_LEVELS, levels, smoothLevels, type Levels } from "../core/post";

const canvas = new OffscreenCanvas(1, 1);
// Buffer transport reads the pixels back every frame.
const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
let port: MessagePort | null = null;
let mode: TransportMode = "buffer";
let lastReportMs = 0;
let seal = createSignSealDetector();
let signer: Worker | null = null;
let signerState: "loading" | "ready" | "failed" = "loading";
// Ids only grow and a CONNECT clears the pending one, so a reply from an earlier session is dropped.
let nextSignId = 0;
let pendingSignId: number | null = null;
let freshSign: SignSample | null = null;
let shownSign: SignSample | null = null;
let signMs: number[] = [];
const signCanvas = new OffscreenCanvas(YOLOX_SIZE, YOLOX_SIZE);
const signCtx = signCanvas.getContext("2d", { willReadFrequently: true })!;
const plates = createPlateStore(idbPlateBackend());
const gestureStore = idbGestureStore();
const RECORD_MS = 2000;
const RECORD_MIN_SAMPLES = 5;
const GAP_WINDOW_MS = 5000;
let recordings: Recordings = {};
let templates: Partial<Record<RecordedJutsu, Float32Array[][]>> = {};
let recording: { id: number; jutsu: RecordedJutsu; index: number; rec: ReturnType<typeof createRecorder>; lastMs: number; startMs: number } | null = null;
const handCounts = createCountHistory(GAP_WINDOW_MS);
const IDLE_HAND_MS = 100;
let lastHandRunMs = -Infinity;
// Thresholds from the M9a probe: a held pose reads 0.07 to 0.08, the other gesture about 0.75.
// Grace above the longest dropout (265 ms) plus the IDLE throttle (100 ms) and a frame.
// A combination forgets its progress 1.5 s after the last frame of its previous step.
const GESTURE_ENTER = 0.25;
const newGestureDetector = () => createGestureDetector({ enter: GESTURE_ENTER, hold: 0.35, graceMs: 500, stepGapMs: 1500 });
let mustRelease = false;
let gestures = newGestureDetector();
let shownGesture: { hands: number; rows: { jutsu: RecordedJutsu; hands: number; distances: number[]; gap: number }[] } | null = null;
const gesturesLoading = gestureStore.load().then(setRecordings, (err) => logError(`gestures not loaded: ${err}`));
let plate: Plate | null = null;
let plateCanvas: OffscreenCanvas | null = null;
const plateLoading = plates.load().then(setPlate);
let segmenter: ImageSegmenter | null = null;
let modelsLoading: Promise<void> | null = null;
let segMs: number[] = [];
let faceLandmarker: FaceLandmarker | null = null;
let faceMs: number[] = [];
let handLandmarker: HandLandmarker | null = null;
let handMs: number[] = [];
const HAND_WIDTH = 320;
const handInput = new OffscreenCanvas(HAND_WIDTH, 1);
const handInputCtx = handInput.getContext("2d")!;
let blade = createBladeController();
let bladeAnchorSmooth = createAnchorSmoother();
const bladeHands = createBladeAnchor();
let sparks: { spark: Spark; born: number }[] = [];
let lastSparkMs = -Infinity;
let shownBlade: { step: BladeStep; hand: boolean } | null = null;
// The blade's face (centre and half width) and whether cutMask holds this frame's person; the bolts' seed base.
let bladeFace: Anchor | null = null;
let bladeFaceMs = -Infinity;
let bladeMasked = false;
let boltSeed0 = 0;
// The throw: pointing held charges it; each strike runs from where the hand was when it went off.
const throwCharge = createThrowCharge();
let strikes: { from: Anchor; dir: Point; born: number; seed: number }[] = [];
let throwAim: Point | null = null;
let fps = createFpsCounter();
// Undefined until tried; null without WebGL2 or after a context loss (2D output, no sprites).
let compositor: Compositor | null | undefined;
// Where the last drawn frame lives: the 2D canvas, or the compositor's canvas.
let output: "gl" | "2d" = "2d";
let glMs: number[] = [];
let glFrameMs = 0;
// This frame's backdrop plan, and whether the compositor took this frame's matte inputs.
let frameBackdrop: BackdropPlan = "none";
let matteFrame = false;
let matteUploadMs = 0;
// Frames the GPU matte drew since the last report.
let matteFrames = 0;
// Nothing draws after the backdrop in IDLE except the debug text: the GL matte may draw the person alone.
const overlayOn = () => lastState !== "IDLE" || settings.debugOverlay;
let crowMs: number[] = [];
let atmosphereMs: number[] = [];
// The lightning keeps the origins where the seal fired; each re-strike draws a new set of bolts.
let boltOrigins: { x: number; y: number }[] | null = null;
let boltSeed = 0;
let boltStrike = -1;
let bolts: Bolt[] = [];
// Spawned from the first person mask of VANISH or REAPPEAR, dropped when the phase ends.
let crows: Crow[] | null = null;
let crowSpawnOpen = false;
// Locked per phase, so the front speed, order and raggedness stay stable while the mask moves.
const dissolveLock = createDissolveLock();
let dissolveNoise: Float32Array | null = null;
let depthBuf: Float32Array | undefined;
let timesBuf: Float32Array | undefined;
// Last eye centres seen as fractions of the frame, from the face model: the eyes leave last. Kept from
// VANISH through REAPPEAR in case the face is lost, cleared when a new seal starts.
let eyeFocus: { x: number; y: number }[] = [];
// Spawned with the crows of VANISH, falling on into VANISHED.
let feathers: Feather[] | null = null;
// Each crow draws up to 3 sprites (two trail copies and itself), each feather one.
const crowData = new Float32Array((CROW_COUNT * 3 + FEATHER_COUNT) * CROW_FLOATS);
// Off until the engine sends the stored settings: everyone in the call sees the overlay.
let settings: Settings = DEFAULT_SETTINGS;
let shownFps = 0;
// Landmarks are normalized, so a 640 px copy keeps the irises at about 10 px across, enough for the iris model.
const FACE_WIDTH = 640;
const faceInput = new OffscreenCanvas(FACE_WIDTH, 360);
const faceInputCtx = faceInput.getContext("2d")!;
let maskPixels: Uint8ClampedArray<ArrayBuffer> | undefined;
// The segmenter reads a small copy of the frame: its mask comes back at input size, and a full-size
// mask would cost a GPU readback and a loop over every pixel each frame.
const SEG_WIDTH = 256;
const segInput = new OffscreenCanvas(SEG_WIDTH, 144);
const segInputCtx = segInput.getContext("2d")!;
// The camera's black and white levels, read from a 64 x 36 copy of the segmenter input every 250 ms;
// the synthetic layers take them (G3 stage 3 grade).
const levelsInput = new OffscreenCanvas(64, 36);
const levelsInputCtx = levelsInput.getContext("2d", { willReadFrequently: true })!;
const LEVELS_EVERY_MS = 250;
let levelsReadMs = -Infinity;
let levelsTarget: Levels = IDENTITY_LEVELS;
let cameraLevels: Levels = IDENTITY_LEVELS;
// Glow sources for the bloom: the emitters draw their bright cores here too, at half size.
let glowCanvas: OffscreenCanvas | null = null;
let glowCtx: OffscreenCanvasRenderingContext2D | null = null;
let glowFrame = false;
// A CPU copy of the segmenter input, read back at most every 250 ms to match the plate to the live camera.
const gainInput = new OffscreenCanvas(1, 1);
const gainInputCtx = gainInput.getContext("2d", { willReadFrequently: true })!;
let gainReadMs = -Infinity;
const MASK_KEEP = 0.5;
let smoothBuf: Float32Array | undefined;
let dilated: Float32Array | undefined;
let blurred: Uint8ClampedArray<ArrayBuffer> | undefined;
// The plate eased toward the live camera's color: rebuilt on a real change, at most every 250 ms.
const gainTracker = createGainTracker();
// The plate's grade per cell for the GL reveal, and the grid shown, eased toward it every frame.
const gainGrid = createGainGrid();
let shownGrid: Gain[] | null = null;
let shownGridMs = 0;
// The GL reveal's mask bytes at mask size, and whether a reveal was queued this frame.
let revealMask: Uint8Array | null = null;
let revealMaskSize = { width: 0, height: 0 };
let revealQueued = false;
const emberCanvas = new OffscreenCanvas(1, 1);
const emberCtx = emberCanvas.getContext("2d")!;
let emberImage: ImageData | null = null;
const GAIN_STEP = 0.02;
const GAIN_REBUILD_MS = 250;
let plateBase: Uint8ClampedArray | null = null;
let plateSmall: Uint8ClampedArray | null = null;
let matched: OffscreenCanvas | null = null;
let matchedBuf: Uint8ClampedArray<ArrayBuffer> | undefined;
let matchedGain: Gain = [1, 1, 1];
let matchedAtMs = -Infinity;
const maskCanvas = new OffscreenCanvas(1, 1);
const maskCtx = maskCanvas.getContext("2d")!;
const revealCanvas = new OffscreenCanvas(1, 1);
const revealCtx = revealCanvas.getContext("2d")!;
let pendingCaptures: number[] = [];
let lastFrameMs = -Infinity;
const CAMERA_LIVE_MS = 1000;
const PREVIEW_WIDTH = 240;
// The background picture, and the camera-size crop of it drawn behind the person: a new canvas on
// each picture or size change, since the vortex caches its room by identity.
let picture: ImageBitmap | null = null;
// Stored but switched off in the popup: the captured room is used and no backdrop is drawn.
const pictureOn = () => (settings.usePicture ? picture : null);
let backdrop: OffscreenCanvas | null = null;
// The person mask of the backdrop, kept for a frame the segmenter gives none.
const backdropMask = new OffscreenCanvas(1, 1);
const backdropMaskCtx = backdropMask.getContext("2d")!;
let backdropAlpha: Uint8ClampedArray<ArrayBuffer> | undefined;
let backdropMasked = false;
const personLayer = new OffscreenCanvas(1, 1);
const personLayerCtx = personLayer.getContext("2d")!;
// Set once loadModels is done: a null segmenter then means it failed, not that it is loading.
let modelsSettled = false;
// The segmenter's last smoothed mask: a second caller in the same frame reuses it, one inference per frame.
// raw: this frame's mask unsmoothed; confidence null when the segmenter gave no mask.
let segMemo: { t: number; confidence: Float32Array | null; raw: Float32Array; width: number; height: number } | null = null;
// The picture stands in for the empty room. The camera may change resolution after the capture: a
// room photo of another aspect counts as missing.
const hasRoom = () => plate !== null && plateFits(plate, canvas.width, canvas.height);
const hasPlate = () => currentBackdrop() !== null || hasRoom();
// The jutsu the seal starts is the one selected in IDLE, kept until the effect ends.
let latched: JutsuId = "crowVanish";
// The jutsu the gesture being made would start (IDLE only); null when no gesture is made.
let candidate: JutsuId | null = null;
const canArm = () => candidate !== null && canStart(candidate, { plate: hasPlate(), segmenter: segmenter !== null, hands: handLandmarker !== null, face: faceLandmarker !== null });
const machineDeps = { canArm, autoEndMs: () => autoEndMs(latched) };
let machine = createVanishStateMachine(machineDeps);
let effects = createEffectController();
let clones = createCloneController();
// Past cutouts of the person (frame through the mask), newest written over the oldest; NaN marks an empty slot.
const RING_SIZE = 12;
const CLONE_DELAYS_MS = [150, 300];
const ring: OffscreenCanvas[] = [];
let ringStamps: number[] = new Array(RING_SIZE).fill(NaN);
let ringNext = 0;
const cutMask = new OffscreenCanvas(1, 1);
const cutMaskCtx = cutMask.getContext("2d")!;
let cutPixels: Uint8ClampedArray<ArrayBuffer> | undefined;
const cloneCanvas = new OffscreenCanvas(1, 1);
const cloneCtx = cloneCanvas.getContext("2d")!;
const chakraTint = new OffscreenCanvas(1, 1);
const chakraTintCtx = chakraTint.getContext("2d")!;
const chakraGlow = new OffscreenCanvas(1, 1);
const chakraGlowCtx = chakraGlow.getContext("2d")!;
let personAt: Box | null = null;
let layout: CloneTransform[] | null = null;
let layoutMs: number | null = null;
// GL clones: the camera for this frame's ring slot.
const cloneCam = new OffscreenCanvas(1, 1);
const cloneCamCtx = cloneCam.getContext("2d")!;
let clonesQueued = false;
// The clones follow this steady box (mass centre, width frozen at the cast's first sight), not personAt.
let cloneBox: Box | null = null;
let castBoxWidth: number | null = null;
// The head's height at the same moment, for the charm clouds (charmBox).
let castBoxTop: number | null = null;
// The cast's first frame (the aura's clock) and the path the ring was last written by.
let clonesStartMs: number | null = null;
let clonesPath: string | null = null;
let puffs: PuffParticle[][] | null = null;
let cloneMs: number[] = [];
// Substitution: the person box frozen at the end of the charge, its puffs and landing dust, the room light
// read at the swap, the log sprites (lit for 2D, the flat albedo for GL), drawn once at LOG_SPRITE and scaled.
const substitution = createSubstitutionController();
let subBox: Box | null = null;
let subPuffs: PuffParticle[][] | null = null;
let subDust: PuffParticle[] | null = null;
let subHidden = false;
let subLight: LogLight | null = null;
let subNoPlateLogged = false;
let logQueued = false;
let logSprite: OffscreenCanvas | null = null;
let logAlbedo: OffscreenCanvas | null = null;
const LOG_SPRITE = { w: 144, h: 320 };
const subGrid = new OffscreenCanvas(32, 18);
const subGridCtx = subGrid.getContext("2d", { willReadFrequently: true })!;
// Set when the sprite threw: plate only until IDLE, so the error prints once.
let logFailed = false;
let stateSinceMs = 0;
// Fireball: the mouth seen while charging (where the ball starts), embers drawn into it, the end smoke,
// a cached soft flame blob, and a switch to gradients only when the flames cost too much.
const fireball = createFireballController();
const mouthSmooth = createAnchorSmoother();
let fireOrigin: Anchor | null = null;
// Where the head points (smoothed), and the cast picked from it as the ball leaves: sideways or at the camera.
let fireAim: Aim | null = null;
let fireMode: CastMode | null = null;
let embers: { ember: Ember; born: number }[] = [];
let lastEmberMs = -Infinity;
let firePuffs: PuffParticle[][] | null = null;
let fireMs: number[] = [];
// Over CROW_LITE_MS of drawing a frame: half the swarm, no trail on the mid tier.
let crowLite = false;
const CROW_LITE_MS = 8;
// Hologram: the jagged edge at mask size at the two morph seeds (bands, the mixed band's pixels and canvas,
// its green copy), the GL pass's mask bytes and its morph, whether a mask was taken this cast (a frame
// without one reuses it), the full-size overlay (clouds, eyes) for GL and the full-size layer for 2D.
const hologram = createHologramController();
let holoBand: Float32Array | undefined;
let holoBandB: Float32Array | undefined;
let holoPixels: Uint8ClampedArray<ArrayBuffer> | undefined;
const holoEdge = new OffscreenCanvas(1, 1);
const holoEdgeCtx = holoEdge.getContext("2d")!;
const holoGreen = new OffscreenCanvas(1, 1);
const holoGreenCtx = holoGreen.getContext("2d")!;
let holoMask: Uint8Array | null = null;
let holoMaskSize = { width: 0, height: 0 };
let holoMorphK = 0;
let holoMasked = false;
let holoQueued = false;
const holoOverlay = new OffscreenCanvas(1, 1);
const holoOverlayCtx = holoOverlay.getContext("2d")!;
const holoLayer = new OffscreenCanvas(1, 1);
const holoLayerCtx = holoLayer.getContext("2d")!;
let holoMs: number[] = [];
// Eased person and face boxes, so the colors and the clouds hold still while the mask jitters.
let holoBox: Box | null = null;
let holoFace: Box | null = null;
let cloudSprite: OffscreenCanvas | undefined;
// Dust cube: its own clasp anchor, frozen when the charge ends; the spin, frozen when the cube lands; the
// cube's outline and dust times on a small grid; the void drawn at grid size (2D) or its mask bytes (GL);
// the motes and their colours; the GL overlay and glass; and a lighter mode.
const dustCube = createDustCubeController();
const cubeHands = createBladeAnchor();
const cubeSmooth = createAnchorSmoother();
let cubeAnchor: Anchor | null = null;
let cubeSpin = 0;
let cubePath: Float32Array | undefined;
let cubeTimes: Float32Array | null = null;
let cubeAlpha: Uint8ClampedArray | undefined;
let cubeVoidPixels: Uint8ClampedArray<ArrayBuffer> | undefined;
const cubeVoid = new OffscreenCanvas(1, 1);
const cubeVoidCtx = cubeVoid.getContext("2d")!;
let cubeMotes: Mote[] = [];
let cubeDustStartMs: number | null = null;
let cubeVoidDust = -1;
let cubePuff: OffscreenCanvas | undefined;
let cubeShards: Shard[] | null = null;
let cubeShatterMs: number | null = null;
let cubeVoidBytes: Uint8Array | undefined;
// The void mask's grid size and a count bumped when it is rebuilt, so the compositor uploads it once per cast.
let cubeVoidSize = { width: 1, height: 1, key: 0 };
let cubeMoteColors: string[] = [];
const cubeGrid = new OffscreenCanvas(1, 1);
const cubeGridCtx = cubeGrid.getContext("2d", { willReadFrequently: true })!;
const cubeOverlay = new OffscreenCanvas(1, 1);
const cubeOverCtx = cubeOverlay.getContext("2d")!;
let cubeOverUsed = false;
let cubeGlass: DustFrame["glass"] = null;
let dustQueued = false;
let dustMs: number[] = [];
let dustLite = false;
// Vortex vanish: the eye it turns about and the face, frozen while no face model runs; the warp's layers.
const vortex = createVortexController();
let vortexPivot: Pivot | null = null;
let vortexOutline: Point[] | null = null;
let vortexCheek: Point | null = null;
// The left eye seen through the mask, and the spin of its pinwheel.
let vortexEye: SharinganEye | null = null;
let vortexSpin = 0;
// Whether cutMask holds a mask from this cast, and when the last one was taken.
let vortexMasked = false;
let vortexSampleMs = -Infinity;
let lacquerGrain: OffscreenCanvas | undefined;
// Full-size layers for the GL warp: the masked person with the spiral mask on, and the ink, wind and eye over it.
const vortexPerson = new OffscreenCanvas(1, 1);
const vortexPersonCtx = vortexPerson.getContext("2d")!;
const vortexOver = new OffscreenCanvas(1, 1);
const vortexOverCtx = vortexOver.getContext("2d")!;
let vortexFrame = false;
// Black stands in for the room when no plate was captured, so the pale wave bands still show on the void.
const vortexBlack = new OffscreenCanvas(1, 1);
const vortexBlackCtx = vortexBlack.getContext("2d")!;
vortexBlackCtx.fillStyle = "#000";
vortexBlackCtx.fillRect(0, 0, 1, 1);
// When this cast's vortex began: the streak noise runs on it, kept small for float precision.
let vortexT0: number | null = null;
let vortexMs: number[] = [];
// Reaper seal: the person at full size, the ghost's body at half size, the blue soul cut-out at mask size,
// the anchors.
const reaper = createReaperController();
const reaperPerson = new OffscreenCanvas(1, 1);
const reaperPersonCtx = reaperPerson.getContext("2d")!;
const reaperGhost = new OffscreenCanvas(1, 1);
const reaperGhostCtx = reaperGhost.getContext("2d")!;
const reaperPale = new OffscreenCanvas(1, 1);
const reaperPaleCtx = reaperPale.getContext("2d")!;
let reaperAt: ReaperAnchors | null = null;
// GL: the soul, hands and flames drawn over the person and the night, and this frame's plan mode.
const reaperFront = new OffscreenCanvas(1, 1);
const reaperFrontCtx = reaperFront.getContext("2d")!;
const reaperProps = new OffscreenCanvas(1, 1);
const reaperPropsCtx = reaperProps.getContext("2d")!;
const reaperGlow = new OffscreenCanvas(1, 1);
const reaperGlowCtx = reaperGlow.getContext("2d")!;
let reaperQueued: "off" | "night" | "oni" = "off";
// On a GL reaper frame the 2D canvas holds only the room: if the compositor fails at present, this draws
// the rest of the seal there in 2D so that frame does not show the empty room.
let reaperFallback: (() => void) | null = null;
// The wisps' clock starts with each cast: a large time would push the noise past float precision.
let reaperT0: number | null = null;
const WISP_WIDTH = 0.05;
// Finger joint angles at a closed grip (rad), and the finger bone lengths in head widths.
const GRIP_BENDS = [0.5, 0.7, 0.6];
const FINGER_BONES = [0.12, 0.09, 0.07];
let reaperMs: number[] = [];
let reaperLite = false;

let lastState = "IDLE";
let tomoeSpin = createTomoeSpin();

// A new connection is a new camera session: no state carries over from the previous one.
function resetSession() {
  dropRecording("camera restarted");
  // Another Meet tab may have recorded while this camera was off.
  gestureStore.load().then(setRecordings, (err) => logError(`gestures not loaded: ${err}`));
  // A capture asked for in the previous session must not grab the first frame of the next one.
  for (const id of pendingCaptures) replyPlate(id, null);
  pendingCaptures = [];
  pendingSignId = null;
  backdropMasked = false;
  resetJutsus();
  // A slow machine stays on gradients for the whole camera session, not just the jutsu that tripped it.
  crowLite = false;
  dustLite = false;
  reaperLite = false;
  fps = createFpsCounter();
  signMs = [];
  segMs = [];
  faceMs = [];
  handMs = [];
  crowMs = [];
  atmosphereMs = [];
  cloneMs = [];
  fireMs = [];
  holoMs = [];
  dustMs = [];
  vortexMs = [];
  reaperMs = [];
  glMs = [];
  if (plateCanvas) resetPlateMatch();
  // A compositor lost to a GPU reset gets another try with the next camera session.
  if (compositor === null) compositor = undefined;
  lastReportMs = 0;
}

const send = (msg: EngineMessage, transfer: Transferable[] = []) => port?.postMessage(msg, transfer);
const log = (message: string) => settings.consoleLogs && send({ type: "log", message });
// A caught failure that turns a feature off: printed whatever the console logs setting.
const logError = (message: string) => send({ type: "log", message, level: "error" });
const fail = (err: unknown) => send({ type: "error", message: String(err) });

function setPlate(next: Plate | null) {
  plate = next;
  self.postMessage({ type: "status", plate: next !== null } satisfies StatusWorkerMessage);
  plateCanvas = null;
  plateBase = null;
  resetPlateMatch();
  if (!next) return;
  plateBase = next.data;
  plateCanvas = new OffscreenCanvas(next.width, next.height);
  plateCanvas.getContext("2d")!.putImageData(new ImageData(new Uint8ClampedArray(next.data), next.width, next.height), 0, 0);
}

function resetPlateMatch() {
  gainTracker.reset();
  gainGrid.reset();
  plateSmall = null;
  matched = null;
  matchedGain = [1, 1, 1];
  matchedAtMs = -Infinity;
}

// The plate at mask size, uncorrected, to compare with the live frame.
function plateAt(width: number, height: number): Uint8ClampedArray {
  if (plateSmall?.length !== width * height * 4) {
    const small = new OffscreenCanvas(width, height);
    const g = small.getContext("2d", { willReadFrequently: true })!;
    g.drawImage(plateCanvas!, 0, 0, width, height);
    plateSmall = g.getImageData(0, 0, width, height).data;
  }
  return plateSmall;
}

function currentBackdrop(): OffscreenCanvas | null {
  const shown = pictureOn();
  if (!shown) return null;
  const { width, height } = canvas;
  if (backdrop?.width !== width || backdrop.height !== height) {
    backdrop = new OffscreenCanvas(width, height);
    const { sx, sy, sw, sh } = coverCrop(shown.width, shown.height, width, height);
    backdrop.getContext("2d")!.drawImage(shown, sx, sy, sw, sh, 0, 0, width, height);
  }
  return backdrop;
}

// Each change bumps it, so a slow decode cannot bring back a picture replaced or removed since.
let pictureGen = 0;

async function setPicture(dataUrl: string | null) {
  const gen = ++pictureGen;
  const next = dataUrl ? await createImageBitmap(new Blob([dataUrlBytes(dataUrl) as Uint8Array<ArrayBuffer>])) : null;
  if (gen !== pictureGen) {
    next?.close();
    return;
  }
  picture?.close();
  // The room's colour match stood still under the picture: measure it afresh.
  gainTracker.reset();
  gainGrid.reset();
  matchedAtMs = -Infinity;
  picture = next;
  backdrop = null;
  backdropMasked = false;
  log(next ? `background picture ${next.width}x${next.height}` : "background picture removed");
}

// The person in front of the picture, as the plan says, before the jutsu draws over it.
function drawBackdrop(frame: VideoFrame, t: number, plan: BackdropPlan) {
  if (plan === "none" || plan === "raw") return;
  const { width, height } = canvas;
  if (plan === "person") {
    try {
      // The raw mask: the smoothed one lags a moving person's trailing edge, which would show the real room.
      segmentMask(frame, t, (_, mask, raw) => {
        // Before the picture goes on: the 2D canvas still holds the raw camera.
        if (!overlayOn() && compositor?.matteReady) {
          const start = performance.now();
          matteFrame = compositor.matteInputs(canvas, raw, mask.width, mask.height, segInput, currentBackdrop()!);
          // Part of the frame's GL cost: present adds it to gl avg.
          matteUploadMs = performance.now() - start;
        }
        sizeTo(backdropMask, mask.width, mask.height);
        backdropAlpha = cutoutAlpha(raw, backdropAlpha);
        // Softens the mask's pixel steps, which would show as a staircase once scaled up.
        blurred = blurAlpha(backdropAlpha, mask.width, mask.height, blurred);
        backdropMaskCtx.putImageData(new ImageData(blurred, mask.width, mask.height), 0, 0);
        backdropMasked = true;
      });
    } catch (err) {
      logError(`segmenter failed, background picture without the person: ${err}`);
      dispose(segmenter!);
      segmenter = null;
      return;
    }
  }
  ctx.drawImage(currentBackdrop()!, 0, 0, width, height);
  if (plan !== "person" || !backdropMasked) return;
  sizeTo(personLayer, width, height);
  personLayerCtx.globalCompositeOperation = "copy";
  personLayerCtx.drawImage(backdropMask, 0, 0, width, height);
  personLayerCtx.globalCompositeOperation = "source-in";
  personLayerCtx.drawImage(frame, 0, 0, width, height);
  ctx.drawImage(personLayer, 0, 0);
}

function matchedPlate(): OffscreenCanvas {
  // A picture is not the room: it is shown as is, with no colour match.
  const picked = currentBackdrop();
  if (picked) return picked;
  const gain = gainTracker.update(null);
  const now = performance.now();
  if (plateBase && gain.some((g, c) => Math.abs(g - matchedGain[c]) > GAIN_STEP) && now - matchedAtMs >= GAIN_REBUILD_MS) {
    if (!matched || matched.width !== plate!.width || matched.height !== plate!.height) {
      matched = new OffscreenCanvas(plate!.width, plate!.height);
      matchedBuf = undefined;
    }
    matchedBuf = applyGain(plateBase, gain, matchedBuf ?? new Uint8ClampedArray(plateBase.length)) as Uint8ClampedArray<ArrayBuffer>;
    matched.getContext("2d")!.putImageData(new ImageData(matchedBuf, plate!.width, plate!.height), 0, 0);
    matchedGain = gain;
    matchedAtMs = now;
  }
  return matched ?? plateCanvas!;
}

// Closing a task whose GPU context is lost can throw too: that must not stop the feed.
function dispose(task: { close(): void }) {
  try {
    task.close();
  } catch (err) {
    log(`close failed: ${err}`);
  }
}

// GPU first, CPU if the GPU delegate cannot start; null if neither can.
async function withFallback<T>(name: string, create: (delegate: "GPU" | "CPU") => Promise<T>): Promise<T | null> {
  for (const delegate of ["GPU", "CPU"] as const) {
    try {
      const task = await create(delegate);
      log(`${name} ready (${delegate})`);
      return task;
    } catch (err) {
      log(`${name} ${delegate} failed: ${err}`);
    }
  }
  return null;
}

async function loadModels() {
  try {
    const vision = await FilesetResolver.forVisionTasks(new URL("./wasm", self.location.href).href);
    const model = (file: string) => new URL(`./models/${file}`, self.location.href).href;
    segmenter = await withFallback("segmenter", (delegate) =>
      ImageSegmenter.createFromOptions(vision, {
        baseOptions: { modelAssetPath: model("selfie_segmenter.tflite"), delegate },
        runningMode: "VIDEO",
        outputConfidenceMasks: true,
        outputCategoryMask: false,
      }),
    );
    faceLandmarker = await withFallback("face landmarker", (delegate) =>
      FaceLandmarker.createFromOptions(vision, {
        baseOptions: { modelAssetPath: model("face_landmarker.task"), delegate },
        runningMode: "VIDEO",
        numFaces: 1,
      }),
    );
    handLandmarker = await withFallback("hand landmarker", (delegate) =>
      HandLandmarker.createFromOptions(vision, {
        baseOptions: { modelAssetPath: model("hand_landmarker.task"), delegate },
        runningMode: "VIDEO",
        numHands: 2,
      }),
    );
  } catch (err) {
    logError(`vision models unavailable: ${err}`);
  }
  modelsSettled = true;
}

function faceLandmarks(frame: VideoFrame, t: number): NormalizedLandmark[] | null {
  if (!faceLandmarker) return null;
  const start = performance.now();
  try {
    const height = Math.round((FACE_WIDTH * frame.displayHeight) / frame.displayWidth);
    if (faceInput.height !== height) faceInput.height = height;
    faceInputCtx.drawImage(frame, 0, 0, FACE_WIDTH, height);
    return faceLandmarker.detectForVideo(faceInput, t).faceLandmarks[0] ?? null;
  } catch (err) {
    logError(`face landmarker failed, glow off: ${err}`);
    dispose(faceLandmarker);
    faceLandmarker = null;
    return null;
  } finally {
    faceMs.push(performance.now() - start);
  }
}

function handPoints(frame: VideoFrame, t: number): NormalizedLandmark[][] {
  if (!handLandmarker) return [];
  const start = performance.now();
  try {
    const height = Math.round((HAND_WIDTH * frame.displayHeight) / frame.displayWidth);
    if (handInput.height !== height) handInput.height = height;
    handInputCtx.drawImage(frame, 0, 0, HAND_WIDTH, height);
    return handLandmarker.detectForVideo(handInput, t).landmarks;
  } catch (err) {
    logError(`hand landmarker failed, blade off: ${err}`);
    dispose(handLandmarker);
    handLandmarker = null;
    return [];
  } finally {
    handMs.push(performance.now() - start);
  }
}

function resetBlade() {
  bladeAnchorSmooth.reset();
  bladeHands.reset();
  sparks = [];
  lastSparkMs = -Infinity;
  bladeFace = null;
  bladeFaceMs = -Infinity;
  boltSeed0 = (Math.random() * 2 ** 31) >>> 0;
  throwCharge.reset();
  strikes = [];
  throwAim = null;
}

const SPARK_EVERY_MS = 40;
const SPARK_TAIL_MS = 30;
const SPARK_WIDTH = 1.5;
const BOLT_MAX = 512;
const THROW_SPARKS = 24;
const STRIKE_MS = 500;
const FACE_EVERY_MS = 100;
// The dim leaves this share of itself on the person.
const DIM_ON_PERSON = 0.2;
const boltBuf = new Float32Array(BOLT_MAX * BOLT_FLOATS);
let boltCount = 0;
const bladeShade = new OffscreenCanvas(1, 1);
const bladeShadeCtx = bladeShade.getContext("2d")!;

// Palette 0 the blade, 1 the genjutsu lightning, 2 the dust cube glass edges, 3 the reaper soul wisps (see BOLT_FRAGMENT).
function queueBolt(x0: number, y0: number, x1: number, y1: number, w: number, alpha: number, caps: number, cuts: readonly number[] = NO_CUTS, palette = 0) {
  if (boltCount === BOLT_MAX || alpha <= 0) return;
  boltBuf.set([x0, y0, x1, y1, w, alpha, caps, palette, ...cuts], boltCount * BOLT_FLOATS);
  boltCount++;
}

const NO_CUTS = [0, 0, 0, 0] as const;
const unit = (p: Point, q: Point) => {
  const l = Math.hypot(q.x - p.x, q.y - p.y) || 1;
  return { x: (q.x - p.x) / l, y: (q.y - p.y) / l };
};
// The bisector between two segment directions: a pixel past it belongs to the next segment.
const bisector = (u: Point, v: Point) => {
  const l = Math.hypot(u.x + v.x, u.y + v.y);
  return l > 1e-6 ? [(u.x + v.x) / l, (u.y + v.y) / l] : [v.x, v.y];
};

// Segments 0 to n-1 of a polyline, each joint split along its bisector.
function queuePolyline(points: Point[], widths: number[], n: number, alpha: number, palette = 0) {
  for (let i = 0; i < n; i++) {
    const p = points[i];
    const q = points[i + 1];
    const u = unit(p, q);
    const start = i > 0 ? bisector(unit(points[i - 1], p), u) : [0, 0];
    const end = i < n - 1 ? bisector(u, unit(q, points[i + 2])) : [0, 0];
    queueBolt(p.x, p.y, q.x, q.y, widths[i], alpha, (i === 0 ? 1 : 0) + (i === n - 1 ? 2 : 0), [...start, ...end], palette);
  }
}

// The person's cut-out and the face, for the dim and the face light; the face model runs at most every 100 ms.
function readBladeScene(frame: VideoFrame, t: number, step: BladeStep) {
  const cfg = settings.jutsus.lightningBlade;
  bladeMasked = false;
  if (segmenter && ((cfg.dim && step.dim > 0) || (cfg.faceLight && step.power > 0))) {
    try {
      segmentMask(frame, t, (confidence, mask) => {
        sizeTo(cutMask, mask.width, mask.height);
        cutPixels = cutoutAlpha(confidence, cutPixels);
        cutMaskCtx.putImageData(new ImageData(cutPixels, mask.width, mask.height), 0, 0);
        bladeMasked = true;
      });
    } catch (err) {
      logError(`segmenter failed, blade dims the person too: ${err}`);
      dispose(segmenter);
      segmenter = null;
    }
  }
  // The face also aims the bolts, so it is read whenever the blade is lit, face light or not.
  if (step.power <= 0) {
    bladeFace = null;
    return;
  }
  if (t - bladeFaceMs < FACE_EVERY_MS) return;
  bladeFaceMs = t;
  const landmarks = faceLandmarks(frame, t);
  if (!landmarks) {
    bladeFace = null;
    return;
  }
  let x0 = 1, x1 = 0, y0 = 1, y1 = 0;
  for (const p of landmarks) {
    x0 = Math.min(x0, p.x);
    x1 = Math.max(x1, p.x);
    y0 = Math.min(y0, p.y);
    y1 = Math.max(y1, p.y);
  }
  const { width, height } = canvas;
  bladeFace = { x: ((x0 + x1) / 2) * width, y: ((y0 + y1) / 2) * height, r: ((x1 - x0) / 2) * width };
}

function drawBlade(frame: VideoFrame, t: number, step: BladeStep, hands: NormalizedLandmark[][], gesture: boolean, lit: boolean, ending: boolean) {
  const cfg = settings.jutsus.lightningBlade;
  const { width, height } = canvas;
  boltCount = 0;
  readBladeScene(frame, t, step);
  if (cfg.dim && step.dim > 0) {
    // The dim falls on the room; the person keeps most of their light.
    sizeTo(bladeShade, width, height);
    bladeShadeCtx.globalCompositeOperation = "copy";
    bladeShadeCtx.fillStyle = `rgba(4, 8, 28, ${0.45 * step.dim})`;
    bladeShadeCtx.fillRect(0, 0, width, height);
    if (bladeMasked) {
      bladeShadeCtx.globalCompositeOperation = "destination-out";
      bladeShadeCtx.globalAlpha = 1 - DIM_ON_PERSON;
      bladeShadeCtx.imageSmoothingEnabled = true;
      bladeShadeCtx.drawImage(cutMask, 0, 0, width, height);
      bladeShadeCtx.globalAlpha = 1;
    }
    ctx.drawImage(bladeShade, 0, 0);
  }
  shownBlade = { step, hand: false };
  if (!step.hands) {
    // Each effect starts between the clasped hands again.
    bladeHands.reset();
    return;
  }
  const anchor = bladeAnchorSmooth.update(bladeHands.update(hands, width, height, t, gesture), t, ending);
  shownBlade = { step, hand: anchor !== null };
  // Pointing with the blade fully lit and the hands parted (never the seal) charges a throw along the finger.
  let aim: Point | null = null;
  if (anchor && lit && !gesture && !bladeHands.clasped) {
    for (const hand of hands) aim ??= pointingDir(hand, width, height);
  }
  if (aim) throwAim = aim;
  const { charge, fired } = throwCharge.update(aim, t);
  const lean = charge > 0 ? throwAim : null;
  if (anchor && fired) {
    strikes.push({ from: { ...anchor }, dir: fired, born: t, seed: (Math.random() * 2 ** 31) >>> 0 });
    for (const spark of throwSparks(anchor, fired, THROW_SPARKS, Math.random)) sparks.push({ spark, born: t });
  }
  if (anchor && step.power > 0) {
    if (cfg.faceLight && bladeFace && bladeMasked) drawFaceLight(anchor, bladeFace, step.power);
    // While charging it sputters: bolts show on some frames only, more often as it builds.
    if (step.power >= 1 || Math.random() < step.power * 2) drawBolts(anchor, t, step.power, lean);
    const flicker = 0.85 + 0.15 * Math.sin(t / 23);
    const radius = anchor.r * 1.2 * step.power * (1 + 0.5 * charge);
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    const core = ctx.createRadialGradient(anchor.x, anchor.y, 0, anchor.x, anchor.y, radius);
    core.addColorStop(0, `rgba(255, 255, 255, ${flicker})`);
    core.addColorStop(0.35, `rgba(150, 210, 255, ${0.8 * flicker})`);
    core.addColorStop(1, "rgba(60, 140, 255, 0)");
    ctx.fillStyle = core;
    ctx.beginPath();
    ctx.arc(anchor.x, anchor.y, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    glowDisc(anchor.x, anchor.y, radius * 0.5, "200, 230, 255", flicker);
  }
  drawStrikes(t);
  drawSparks(anchor, t, step.power, cfg.sparks);
  if (compositor && boltCount) compositor.bolt(boltBuf, boltCount);
  else if (boltCount) strokeBolts();
}

// The blade's cold light on the face, kept to the person.
function drawFaceLight(anchor: Anchor, face: Anchor, power: number) {
  const light = faceLight(anchor, face, power);
  if (light.intensity <= 0) return;
  const { width, height } = canvas;
  // Only the light's square is filled, masked and composited.
  const x0 = Math.max(0, Math.floor(light.x - light.radius));
  const y0 = Math.max(0, Math.floor(light.y - light.radius));
  const w = Math.min(width, Math.ceil(light.x + light.radius)) - x0;
  const h = Math.min(height, Math.ceil(light.y + light.radius)) - y0;
  if (w <= 0 || h <= 0) return;
  sizeTo(bladeShade, width, height);
  bladeShadeCtx.globalCompositeOperation = "copy";
  const g = bladeShadeCtx.createRadialGradient(light.x, light.y, 0, light.x, light.y, light.radius);
  g.addColorStop(0, `rgba(110, 180, 255, ${light.intensity})`);
  g.addColorStop(1, "rgba(110, 180, 255, 0)");
  bladeShadeCtx.fillStyle = g;
  bladeShadeCtx.fillRect(x0, y0, w, h);
  bladeShadeCtx.globalCompositeOperation = "destination-in";
  bladeShadeCtx.imageSmoothingEnabled = true;
  const sx = cutMask.width / width;
  const sy = cutMask.height / height;
  bladeShadeCtx.drawImage(cutMask, x0 * sx, y0 * sy, w * sx, h * sy, x0, y0, w, h);
  ctx.save();
  ctx.globalCompositeOperation = "screen";
  ctx.drawImage(bladeShade, x0, y0, w, h, x0, y0, w, h);
  ctx.restore();
}

// Each slot's bolt grows out of the hand and fades; its white core also goes to the glow.
function drawBolts(anchor: Anchor, t: number, power: number, aim: Point | null) {
  // While a throw charges, the bolts lean along the finger.
  const dir = aim ?? forward(bladeFace, anchor);
  const g = glow();
  if (g) {
    g.save();
    g.lineCap = "round";
    g.strokeStyle = "rgb(235, 245, 255)";
  }
  for (let slot = 0; slot < BOLT_SLOTS; slot++) {
    const { seed, age } = boltSlot(slot, t, boltSeed0);
    const { reach, alpha } = boltLife(age);
    if (alpha <= 0) continue;
    const { main, branches } = bladeBolt(anchor, dir, power, seed);
    const shown = Math.max(1, Math.ceil(reach * (main.points.length - 1)));
    const lines = [{ bolt: main, n: shown }];
    // A fork grows once the bolt has passed the point it leaves from, reaching its tip with the main tip.
    const last = main.points.length - 1;
    for (const b of branches) {
      const from = main.points.indexOf(b.points[0]);
      const n = Math.min(b.points.length - 1, Math.ceil(((reach * last - from) / (last - from)) * (b.points.length - 1)));
      if (n > 0) lines.push({ bolt: b, n });
    }
    for (const { bolt, n } of lines) {
      queuePolyline(bolt.points, bolt.widths, n, alpha);
      if (g) {
        g.globalAlpha = alpha;
        g.lineWidth = Math.max(1, bolt.widths[0]);
        g.beginPath();
        for (let i = 0; i <= n; i++) (i ? g.lineTo(bolt.points[i].x, bolt.points[i].y) : g.moveTo(bolt.points[i].x, bolt.points[i].y));
        g.stroke();
      }
    }
  }
  g?.restore();
}

// Without the compositor: the queued polylines (a start cap opens one) stroked whole on 2D, so joints do not
// bead, a blue halo under a white core.
function strokeBolts() {
  const lines: { path: Path2D; width: number; alpha: number }[] = [];
  for (let i = 0; i < boltCount; i++) {
    const o = i * BOLT_FLOATS;
    if (boltBuf[o + 6] % 2 === 1 || !lines.length) {
      lines.push({ path: new Path2D(), width: boltBuf[o + 4], alpha: boltBuf[o + 5] });
      lines[lines.length - 1].path.moveTo(boltBuf[o], boltBuf[o + 1]);
    }
    lines[lines.length - 1].path.lineTo(boltBuf[o + 2], boltBuf[o + 3]);
  }
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  for (const [scale, color] of [
    [4, "70, 150, 255"],
    [1, "235, 245, 255"],
  ] as const) {
    for (const line of lines) {
      ctx.strokeStyle = `rgba(${color}, ${(scale > 1 ? 0.3 : 0.95) * line.alpha})`;
      ctx.lineWidth = Math.max(1, line.width * scale);
      ctx.stroke(line.path);
    }
  }
  ctx.restore();
}

// Each throw's strike: a long bolt to the frame edge that grows out of the hand, forks and fades.
function drawStrikes(t: number) {
  if (!strikes.length) return;
  const { width, height } = canvas;
  strikes = strikes.filter((s) => t - s.born < STRIKE_MS);
  const g = glow();
  for (const s of strikes) {
    const { reach, alpha } = strikeLife(t - s.born);
    if (alpha <= 0) continue;
    const { main, branches } = strikeBolt(s.from, s.dir, width, height, s.seed);
    const last = main.points.length - 1;
    const shown = Math.max(1, Math.ceil(reach * last));
    queuePolyline(main.points, main.widths, shown, alpha);
    for (const b of branches) {
      const from = main.points.indexOf(b.points[0]);
      const n = Math.min(b.points.length - 1, Math.ceil(((reach * last - from) / (last - from)) * (b.points.length - 1)));
      if (n > 0) queuePolyline(b.points, b.widths, n, alpha);
    }
    if (g) {
      g.save();
      g.globalAlpha = alpha;
      g.lineCap = "round";
      g.lineJoin = "round";
      g.strokeStyle = "rgb(235, 245, 255)";
      g.lineWidth = Math.max(1, main.widths[0]);
      g.beginPath();
      for (let i = 0; i <= shown; i++) (i ? g.lineTo(main.points[i].x, main.points[i].y) : g.moveTo(main.points[i].x, main.points[i].y));
      g.stroke();
      g.restore();
    }
  }
}

// Sparks fly off as short streaks, into the bolt layer; the ambient ones only with the sparks setting.
function drawSparks(anchor: Anchor | null, t: number, power: number, spawn: boolean) {
  if (spawn && anchor && power >= 1 && t - lastSparkMs >= SPARK_EVERY_MS) {
    for (const spark of spawnSparks(anchor, 2, Math.random)) sparks.push({ spark, born: t });
    lastSparkMs = t;
  }
  if (!sparks.length) return;
  const alive: typeof sparks = [];
  for (const s of sparks) {
    const f = sparkTail(s.spark, t - s.born, SPARK_TAIL_MS);
    if (!f) continue;
    alive.push(s);
    queueBolt(f.x0, f.y0, f.x1, f.y1, SPARK_WIDTH, f.alpha, 3);
  }
  sparks = alive;
}

// The 2D fallbacks take over: the hologram's 2D cut-out was not kept up on GL frames, so it waits for a mask.
function loseCompositor() {
  compositor = null;
  holoMasked = false;
}

// Built at connect, before the models load, so the shader compile and the atlas do not stall a frame.
function ensureCompositor() {
  if (compositor !== undefined) return;
  try {
    compositor = createCompositor(() => {
      log("compositor: WebGL context lost, 2D output");
      loseCompositor();
    });
    log(compositor ? `compositor ready, ${compositor.matteStatus}` : "compositor: no WebGL2, 2D output, sprites off");
  } catch (err) {
    logError(`compositor failed, 2D output: ${err}`);
    compositor = null;
  }
}

// The genjutsu: colors pulled toward red, dark red edges closing in, and the seal's lightning.
function drawAtmosphere(effect: Effect) {
  const a = effect.atmosphere;
  const { width: w, height: h } = canvas;
  if (effect.lightning === null) boltOrigins = null;
  if (a <= 0 && effect.lightning === null) return;
  const start = performance.now();
  // With the GL reveal the tint is in its pass.
  if (a > 0 && !glReveal()) {
    ctx.save();
    ctx.globalCompositeOperation = "color";
    ctx.globalAlpha = 0.7 * a;
    ctx.fillStyle = "#b00000";
    ctx.fillRect(0, 0, w, h);
    ctx.globalCompositeOperation = "source-over";
    ctx.globalAlpha = 1;
    const r = Math.hypot(w, h) / 2;
    const vignette = ctx.createRadialGradient(w / 2, h / 2, r * 0.35, w / 2, h / 2, r);
    vignette.addColorStop(0, "rgba(20, 0, 0, 0)");
    vignette.addColorStop(1, `rgba(20, 0, 0, ${0.85 * a})`);
    ctx.fillStyle = vignette;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
  }
  if (effect.lightning !== null) drawLightning(effect.lightning, w, h);
  atmosphereMs.push(performance.now() - start);
}

// The GL lightning's core width, as a share of the frame height.
const LIGHTNING_CORE = 0.004;

function drawLightning(p: number, w: number, h: number) {
  const { reach, alpha, strike } = lightningFrame(p);
  if (alpha <= 0) return;
  if (!boltOrigins) {
    boltOrigins = lightningOrigins(eyeFocus, w, h);
    boltSeed = (Math.random() * 2 ** 32) >>> 0;
    boltStrike = -1;
  }
  if (strike !== boltStrike) {
    bolts = lightningBolts(boltOrigins, w, h, boltSeed + strike);
    boltStrike = strike;
  }
  const paths: { x: number; y: number }[][] = [];
  for (const bolt of bolts) {
    const shown = Math.max(2, Math.ceil(reach * (bolt.main.length - 1)) + 1);
    paths.push(bolt.main.slice(0, shown));
    // A fork shows once the bolt has passed the point it leaves from.
    for (const branch of bolt.branches) if (branch.from < shown - 1) paths.push(branch.points);
  }
  const path = new Path2D();
  for (const line of paths) line.forEach((pt, i) => (i ? path.lineTo(pt.x, pt.y) : path.moveTo(pt.x, pt.y)));
  if (compositor) {
    // GL: a purple halo around a near-black core, over the reveal.
    boltCount = 0;
    for (const line of paths) queuePolyline(line, new Array(line.length).fill(h * LIGHTNING_CORE), line.length - 1, alpha, 1);
    compositor.bolt(boltBuf, boltCount);
  } else {
    ctx.save();
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    // A wide purple glow, a brighter inner glow, then a near-black core.
    for (const [width, color] of [
      [h * 0.016, `rgba(130, 40, 255, ${0.35 * alpha})`],
      [h * 0.007, `rgba(185, 110, 255, ${0.6 * alpha})`],
      [Math.max(1, h * 0.0025), `rgba(12, 0, 22, ${alpha})`],
    ] as const) {
      ctx.lineWidth = width;
      ctx.strokeStyle = color;
      ctx.stroke(path);
    }
    ctx.restore();
  }
  // The inner purple glow is the source; the wide one is already a halo.
  const g = glow();
  if (g) {
    g.lineJoin = "round";
    g.lineCap = "round";
    g.lineWidth = h * 0.007;
    g.strokeStyle = `rgba(185, 110, 255, ${0.6 * alpha})`;
    g.stroke(path);
  }
}

// Feathers first, so the crows fly over them.
function drawSprites(effect: Effect, reverse: boolean) {
  if (!crows?.length && !feathers?.length) return;
  if (!compositor) return;
  const start = performance.now();
  let count = 0;
  const put = (f: CrowFrame) => {
    const o = count++ * CROW_FLOATS;
    crowData[o] = f.x;
    crowData[o + 1] = f.y;
    crowData[o + 2] = f.size;
    crowData[o + 3] = f.heading;
    crowData[o + 4] = f.alpha;
    crowData[o + 5] = f.frame;
    crowData[o + 6] = f.roll;
  };
  if (feathers && effect.sinceVanishMs !== null) {
    for (const feather of feathers) {
      const f = featherFrame(feather, effect.sinceVanishMs);
      if (f) put(f);
    }
  }
  (crows ?? []).forEach((crow, i) => {
    if (crowLite && crow.tier === "swarm" && i % 2) return;
    for (const f of crowTrail(crow, effect.vanish, reverse, crow.tier === "swarm" || (crow.tier === "mid" && !crowLite))) put(f);
  });
  compositor.sprites(crowData, count);
  crowMs.push(performance.now() - start);
}

// Red light on both irises, brighter as the charge builds. The eyes are tracked even before they glow
// (first frame of REAPPEAR), so the dissolve starts from where they are now.
// Radial glow stops over each iris: offset, rgb, and alpha as a share of the spot's own.
type GlowStops = [number, string, number][];
const RED_EYE: GlowStops = [[0, "255, 60, 40", 0.6], [0.35, "220, 0, 0", 0.5], [1, "120, 0, 0", 0]];
const HOLO_EYE: GlowStops = [[0, "230, 140, 255", 0.6], [0.3, "180, 80, 230", 0.35], [1, "90, 20, 140", 0]];

function drawIrisGlow(landmarks: NormalizedLandmark[], glow: number, stops: GlowStops, g: OffscreenCanvasRenderingContext2D = ctx) {
  g.save();
  g.globalCompositeOperation = "lighter";
  for (const spot of irisGlow(landmarks, canvas.width, canvas.height, glow)) {
    const gradient = g.createRadialGradient(spot.x, spot.y, 0, spot.x, spot.y, spot.radius);
    for (const [offset, rgb, alpha] of stops) gradient.addColorStop(offset, `rgba(${rgb}, ${spot.alpha * alpha})`);
    g.fillStyle = gradient;
    g.fillRect(spot.x - spot.radius, spot.y - spot.radius, spot.radius * 2, spot.radius * 2);
  }
  g.restore();
}

function eyeGlow(frame: VideoFrame, t: number, effect: Effect) {
  const { glow, morph, flare, vanish } = effect;
  const landmarks = faceLandmarks(frame, t);
  if (!landmarks) return;
  eyeFocus = sharinganEyes(landmarks, canvas.width, canvas.height, 1).map((eye) => ({ x: eye.x / canvas.width, y: eye.y / canvas.height }));
  if (glow <= 0) return;
  const angle = tomoeSpin.update(t, spinRate(glow, morph));
  drawIrisGlow(landmarks, glow, RED_EYE);
  const eyes = sharinganEyes(landmarks, canvas.width, canvas.height, glow);
  for (const eye of eyes) {
    drawSharingan(eye, angle, morph);
    // The bloom lies over the plate: it fades out in the first quarter of the vanish, before the face goes.
    glowDisc(eye.x, eye.y, eye.radius * 0.8, "255, 40, 30", 0.7 * eye.alpha * Math.max(0, 1 - 4 * vanish));
  }
  if (flare > 0) for (const eye of eyes) drawFlare(eye, flare);
}

// A red bloom and thin light streaks across the eye as the Mangekyō bursts on.
function drawFlare(eye: SharinganEye, flare: number) {
  const { x, y, radius: r } = eye;
  if (r < 1) return;
  const a = flare * eye.alpha;
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  const bloom = ctx.createRadialGradient(x, y, 0, x, y, r * 4);
  bloom.addColorStop(0, `rgba(255, 70, 50, ${a * 0.8})`);
  bloom.addColorStop(0.3, `rgba(220, 0, 0, ${a * 0.4})`);
  bloom.addColorStop(1, "rgba(120, 0, 0, 0)");
  ctx.fillStyle = bloom;
  ctx.fillRect(x - r * 4, y - r * 4, r * 8, r * 8);
  ctx.lineWidth = Math.max(1, r * 0.12);
  for (const [tilt, length] of [[0, 10], [0.35, 6], [-0.35, 6]]) {
    const dx = Math.cos(tilt) * r * length;
    const dy = Math.sin(tilt) * r * length;
    const streak = ctx.createLinearGradient(x - dx, y - dy, x + dx, y + dy);
    streak.addColorStop(0, "rgba(255, 60, 40, 0)");
    streak.addColorStop(0.5, `rgba(255, 110, 90, ${a})`);
    streak.addColorStop(1, "rgba(255, 60, 40, 0)");
    ctx.strokeStyle = streak;
    ctx.beginPath();
    ctx.moveTo(x - dx, y - dy);
    ctx.lineTo(x + dx, y + dy);
    ctx.stroke();
  }
  ctx.restore();
}

// Wet highlights fixed to the eye (irisSpecular), over the tomoe, soft at their rims.
function drawSpecular(g: OffscreenCanvasRenderingContext2D, eye: SharinganEye) {
  g.globalAlpha = 1;
  for (const spot of irisSpecular(eye)) {
    if (spot.rx < 0.5) continue;
    g.save();
    g.translate(spot.x, spot.y);
    g.scale(spot.rx, spot.ry);
    const shine = g.createRadialGradient(0, 0, 0, 0, 0, 1);
    shine.addColorStop(0, `rgba(255, 255, 255, ${spot.alpha})`);
    shine.addColorStop(0.6, `rgba(255, 235, 230, ${spot.alpha * 0.5})`);
    shine.addColorStop(1, "rgba(255, 235, 230, 0)");
    g.fillStyle = shine;
    g.beginPath();
    g.arc(0, 0, 1, 0, Math.PI * 2);
    g.fill();
    g.restore();
  }
}

// Iris clipped to the eye opening so the lids cover it, drawn on g (the frame by default): red disk, dark rims, pupil, three tomoe.
function drawSharingan(eye: SharinganEye, angle: number, morph: number, g: OffscreenCanvasRenderingContext2D = ctx) {
  const { x, y, radius: r } = eye;
  if (r < 1) return;
  g.save();
  g.beginPath();
  eye.contour.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)));
  g.closePath();
  g.clip();
  g.globalAlpha = eye.alpha;
  const iris = g.createRadialGradient(x, y, 0, x, y, r);
  iris.addColorStop(0, "#ff2a2a");
  iris.addColorStop(0.75, "#c00010");
  iris.addColorStop(1, "#4a0004");
  g.fillStyle = iris;
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = "#140000";
  g.lineWidth = r * 0.1;
  g.beginPath();
  g.arc(x, y, r * 0.95, 0, Math.PI * 2);
  g.stroke();
  g.lineWidth = r * 0.05;
  g.fillStyle = "#050000";
  if (morph > 0) {
    // The blades grow out of the pupil as the tomoe merge into them.
    g.globalAlpha = eye.alpha * morph;
    for (const blade of pinwheelBlades(x, y, r * (0.4 + 0.6 * morph), angle)) {
      g.beginPath();
      blade.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)));
      g.closePath();
      g.fill();
    }
  }
  const tomoeAlpha = eye.alpha * (1 - morph);
  // The tomoe and their ring slide in toward the pupil as they merge.
  const rr = r * (1 - 0.6 * morph);
  g.globalAlpha = tomoeAlpha * 0.7;
  g.beginPath();
  g.arc(x, y, rr * TOMOE_RING, 0, Math.PI * 2);
  g.stroke();
  g.globalAlpha = eye.alpha;
  g.beginPath();
  g.arc(x, y, r * 0.25, 0, Math.PI * 2);
  g.fill();
  if (morph >= 1) {
    drawSpecular(g, eye);
    g.restore();
    return;
  }
  g.globalAlpha = tomoeAlpha;
  const d = rr * 0.14;
  for (const p of tomoePoints(x, y, rr, angle)) {
    const a = Math.atan2(p.y - y, p.x - x);
    const n = { x: Math.cos(a), y: Math.sin(a) };
    const back = { x: Math.sin(a), y: -Math.cos(a) };
    const tipAngle = a - 0.8;
    const tip = { x: x + rr * TOMOE_RING * 1.1 * Math.cos(tipAngle), y: y + rr * TOMOE_RING * 1.1 * Math.sin(tipAngle) };
    g.beginPath();
    g.arc(p.x, p.y, d, 0, Math.PI * 2);
    g.fill();
    // The comma tail trails behind the spin, curving outward along the ring.
    g.beginPath();
    g.moveTo(p.x + n.x * d, p.y + n.y * d);
    g.quadraticCurveTo(p.x + back.x * d * 1.8 + n.x * d * 1.1, p.y + back.y * d * 1.8 + n.y * d * 1.1, tip.x, tip.y);
    g.quadraticCurveTo(p.x + back.x * d * 1.2 - n.x * d * 0.4, p.y + back.y * d * 1.2 - n.y * d * 0.4, p.x - n.x * d, p.y - n.y * d);
    g.closePath();
    g.fill();
  }
  drawSpecular(g, eye);
  g.restore();
}

// Runs the segmenter on a small copy of the frame and hands over the smoothed person mask, valid
// only inside the callback.
function segmentMask(frame: VideoFrame, t: number, use: (confidence: Float32Array, mask: { width: number; height: number }, raw: Float32Array) => void) {
  const height = Math.round((SEG_WIDTH * frame.displayHeight) / frame.displayWidth);
  if (segInput.height !== height) segInput.height = height;
  // The smoothing buffer is dropped on a state change: a memo from before it is stale.
  // A frame with no mask is memoized too: a second run at the same timestamp would make MediaPipe throw.
  if (segMemo?.t === t && (segMemo.confidence === null || segMemo.confidence === smoothBuf)) {
    if (segMemo.confidence) use(segMemo.confidence, segMemo, segMemo.raw);
    return;
  }
  segInputCtx.drawImage(frame, 0, 0, SEG_WIDTH, height);
  const now = performance.now();
  if (compositor && now - levelsReadMs >= LEVELS_EVERY_MS) {
    levelsReadMs = now;
    levelsInputCtx.drawImage(segInput, 0, 0, levelsInput.width, levelsInput.height);
    levelsTarget = levels(levelsInputCtx.getImageData(0, 0, levelsInput.width, levelsInput.height).data);
  }
  segmenter!.segmentForVideo(segInput, t, (result) => {
    const mask = result.confidenceMasks?.[0];
    if (!mask) {
      segMemo = { t, confidence: null, raw: new Float32Array(0), width: 0, height: 0 };
      return;
    }
    const raw = Float32Array.from(mask.getAsFloat32Array());
    // Half the last mask in each new one steadies the edge.
    const confidence = smoothMask(smoothBuf, raw, MASK_KEEP);
    smoothBuf = confidence;
    segMemo = { t, confidence, raw, width: mask.width, height: mask.height };
    use(confidence, mask, raw);
  });
}

// Samples the live background against the plate, at most every everyMs, so the plate matches the room's light.
function readGain(confidence: Float32Array, mask: { width: number; height: number }, everyMs: number) {
  if (pictureOn()) return;
  const now = performance.now();
  if (segInput.width !== mask.width || segInput.height !== mask.height || now - gainReadMs < everyMs) return;
  gainReadMs = now;
  if (gainInput.width !== mask.width || gainInput.height !== mask.height) {
    gainInput.width = mask.width;
    gainInput.height = mask.height;
  }
  gainInputCtx.drawImage(segInput, 0, 0);
  const live = gainInputCtx.getImageData(0, 0, mask.width, mask.height).data;
  const still = plateAt(mask.width, mask.height);
  gainTracker.update(backgroundGain(live, still, confidence));
  if (compositor) gainGrid.update(backgroundGainGrid(live, still, confidence, mask.width, mask.height));
}

// Fills maskCanvas with the part of the person the front has passed at s, or for the GL reveal
// (gpu) the mask bytes and the ember band's glow; false if the segmenter gave none.
function segment(frame: VideoFrame, t: number, s: number, gpu = false): boolean {
  let masked = false;
  segmentMask(frame, t, (confidence, mask) => {
    if (maskCanvas.width !== mask.width || maskCanvas.height !== mask.height) {
      maskCanvas.width = mask.width;
      maskCanvas.height = mask.height;
    }
    readGain(confidence, mask, GAIN_REBUILD_MS);
    depthBuf = distanceInside(confidence, mask.width, mask.height, depthBuf);
    if (dissolveNoise?.length !== confidence.length) {
      dissolveNoise = noiseField(mask.width, mask.height, Math.random);
      dissolveLock.reset();
    }
    // Mask pixels are indexed by their corner: shift the eye centres by half a pixel to match.
    const points = eyeFocus.map((p) => ({ x: p.x * mask.width - 0.5, y: p.y * mask.height - 0.5 }));
    const depth = depthBuf;
    const { scale, reach } = dissolveLock.update(maxDepth(depth), points.length > 0, () => eyeReach(depth, mask.width, points));
    timesBuf = dissolveTimes(depth, scale, dissolveNoise, reach === null ? undefined : { width: mask.width, points, reach }, timesBuf);
    // The mask is only valid inside this callback: crows sample it here, each taking off as the front passes its point.
    if (!crows && crowSpawnOpen) {
      const birth = sampleMaskPoints(confidence, mask.width, mask.height, CROW_COUNT, Math.random);
      const delays = birth.map((p) => frontPassS(timeAt(timesBuf!, mask.width, mask.height, p)));
      if (birth.length) {
        crows = spawnCrows(birth, canvas.width, canvas.height, Math.random, delays);
        // Feathers only as the body breaks apart, not as it comes back.
        if (lastState === "VANISH") {
          feathers = spawnFeathers(birth.slice(0, FEATHER_COUNT), featherBirths(delays), canvas.width, canvas.height, Math.random);
        }
      }
    }
    // One mask pixel more, so the plate also covers the hair fringe.
    dilated = dilateMask(confidence, mask.width, mask.height, dilated);
    if (gpu) {
      revealMask = revealBytes(timesBuf, dilated, revealMask ?? undefined);
      revealMaskSize = { width: mask.width, height: mask.height };
      emberGlow(timesBuf, revealMask, s, mask.width, mask.height);
      masked = true;
      return;
    }
    maskPixels = dissolveAlpha(dilated, timesBuf, s, maskPixels);
    // Softens the mask's pixel steps, which would otherwise show as a staircase once scaled up 5x.
    blurred = blurAlpha(maskPixels, mask.width, mask.height, blurred);
    maskCtx.putImageData(new ImageData(blurred, mask.width, mask.height), 0, 0);
    masked = true;
  });
  return masked;
}

// Frees the ring too: 12 full-size canvases are tens of MB.
function resetClones() {
  ring.length = 0;
  ringNext = 0;
  ringStamps = new Array(RING_SIZE).fill(NaN);
  personAt = null;
  layout = null;
  layoutMs = null;
  clonesStartMs = null;
  clonesPath = null;
  cloneBox = null;
  castBoxWidth = null;
  castBoxTop = null;
  puffs = null;
  compositor?.releaseClones();
  hearts = [];
  lastHeartMs = -Infinity;
}

// Charm mode: hearts popping around the clones, and a cached soft cloud puff.
let hearts: Heart[] = [];
let lastHeartMs = -Infinity;
let cloudPuff: OffscreenCanvas | null = null;
const HEART_EVERY_MS = 250;
const CHARM_TINT = 0.35;
const pink = (a: number) => `rgba(${CHARM_PINK.r}, ${CHARM_PINK.g}, ${CHARM_PINK.b}, ${a})`;

const sizeTo = (c: OffscreenCanvas, width: number, height: number) => {
  if (c.width !== width || c.height !== height) {
    c.width = width;
    c.height = height;
  }
};

// Cuts the person out of the frame into the next ring slot; false if the segmenter gave no mask.
function cutOut(frame: VideoFrame, t: number): boolean {
  let masked = false;
  segmentMask(frame, t, (confidence, mask) => {
    sizeTo(cutMask, mask.width, mask.height);
    cutPixels = cutoutAlpha(confidence, cutPixels);
    cutMaskCtx.putImageData(new ImageData(cutPixels, mask.width, mask.height), 0, 0);
    personAt = personBox(confidence, mask.width, mask.height);
    steadyCloneBox(confidence, mask.width, mask.height);
    masked = true;
  });
  if (!masked) return false;
  const { width, height } = canvas;
  ring[ringNext] ??= new OffscreenCanvas(width, height);
  const slot = ring[ringNext];
  sizeTo(slot, width, height);
  const g = slot.getContext("2d")!;
  g.globalCompositeOperation = "copy";
  g.drawImage(cutMask, 0, 0, width, height);
  g.globalCompositeOperation = "source-in";
  g.drawImage(frame, 0, 0, width, height);
  ringStamps[ringNext] = t;
  ringNext = (ringNext + 1) % RING_SIZE;
  return true;
}

// The live person's cutout is the slot just written.
const liveCutout = () => ring[(ringNext + RING_SIZE - 1) % RING_SIZE];

// A blue aura around the person (pink in charm mode): the mask tinted, blurred at mask size and scaled up a little.
function drawChakra(level: number, t: number, ctx2d: boolean) {
  const w = cutMask.width;
  const h = cutMask.height;
  sizeTo(chakraTint, w, h);
  sizeTo(chakraGlow, w, h);
  chakraTintCtx.globalCompositeOperation = "copy";
  chakraTintCtx.drawImage(cutMask, 0, 0);
  chakraTintCtx.globalCompositeOperation = "source-in";
  chakraTintCtx.fillStyle = settings.jutsus.shadowClones.charm ? pink(1) : "rgb(70, 170, 255)";
  chakraTintCtx.fillRect(0, 0, w, h);
  chakraGlowCtx.clearRect(0, 0, w, h);
  chakraGlowCtx.filter = "blur(4px)";
  const grow = 1.08;
  chakraGlowCtx.drawImage(chakraTint, (w * (1 - grow)) / 2, h * (1 - grow), w * grow, h * grow);
  chakraGlowCtx.filter = "none";
  const { width, height } = canvas;
  if (!ctx2d) {
    // GL: the shader draws the aura; its rim feeds the bloom.
    const e = glow();
    if (e) {
      e.save();
      e.globalAlpha = 0.5 * level;
      e.drawImage(chakraGlow, 0, 0, e.canvas.width, e.canvas.height);
      e.restore();
    }
    return;
  }
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  // A slow flicker, so the aura reads as energy rather than a halo.
  ctx.globalAlpha = level * (0.75 + 0.25 * Math.sin(t / 60));
  ctx.drawImage(chakraGlow, 0, 0, width, height);
  ctx.restore();
  ctx.drawImage(liveCutout(), 0, 0);
}

const HOLO_GREEN = "rgb(60, 255, 140)";
const HOLO_EASE = 0.15;
const RING_EYE_FILL = "#e08cf0";
const RING_EYE_LINE = "#6a1e86";
const RING_EYE_PUPIL = "#2a0838";
const RING_EYE_SHINE = "rgba(200, 225, 255, 0.9)";

// The person as a quiet hologram: the room dimmed, a hollow near-black silhouette with a faint trace of the
// person, soft rainbow colors fading in toward the bottom, faint scanlines, a slow sweep, a rare glitch line,
// an outline that morphs slowly, split into green and rainbow, and pale ringed eyes (the GL pass, see
// HOLO_FRAGMENT). Without GL: the silhouette, the green outline, the clouds and the eyes on 2D.
function drawHologram(frame: VideoFrame, t: number, step: HologramStep) {
  if (step.level <= 0 || !segmenter) return;
  // Timed without the two models, so the average weighs only the drawing.
  let drawMs = 0;
  try {
    segmentMask(frame, t, (confidence, mask) => {
      const start = performance.now();
      const { width: w, height: h } = mask;
      const { seedA, seedB, k } = edgeMorph(t);
      holoBand = edgeBand(confidence, w, h, seedA, holoBand);
      holoBandB = edgeBand(confidence, w, h, seedB, holoBandB);
      holoMorphK = k;
      // On GL the 2D edge only feeds the glow tap: skip it when there is no bloom.
      const edgeOn = !compositor || compositor.bloomReady;
      if (compositor) {
        holoMask = holoBytes(confidence, holoBand, holoBandB, holoMask ?? undefined);
        holoMaskSize = { width: w, height: h };
      } else {
        sizeTo(cutMask, w, h);
        cutPixels = cutoutAlpha(confidence, cutPixels);
        cutMaskCtx.putImageData(new ImageData(cutPixels, w, h), 0, 0);
      }
      if (edgeOn) {
        holoPixels = holoPixels && holoPixels.length === holoBand.length * 4 ? holoPixels : new Uint8ClampedArray(holoBand.length * 4);
        for (let i = 0; i < holoBand.length; i++) {
          holoPixels[i * 4] = holoPixels[i * 4 + 1] = holoPixels[i * 4 + 2] = 255;
          holoPixels[i * 4 + 3] = (holoBand[i] * (1 - k) + holoBandB[i] * k) * 255;
        }
        sizeTo(holoEdge, w, h);
        holoEdgeCtx.putImageData(new ImageData(holoPixels, w, h), 0, 0);
      }
      personAt = personBox(confidence, w, h);
      holoMasked = true;
      drawMs = performance.now() - start;
    });
  } catch (err) {
    logError(`segmenter failed, hologram off: ${err}`);
    dispose(segmenter);
    segmenter = null;
  }
  // A frame without a mask keeps the last one, so the hologram does not blink off.
  if (!holoMasked) return;
  const landmarks = step.face ? faceLandmarks(frame, t) : null;
  const start = performance.now();
  const { width, height } = canvas;
  if (personAt) holoBox = smoothBox(holoBox, personAt, HOLO_EASE);
  const face = landmarks && landmarkBox(landmarks);
  if (face) holoFace = smoothBox(holoFace, face, HOLO_EASE);
  const glowCtx = glow();
  if (!compositor || glowCtx) tintEdge(holoGreen, holoGreenCtx, HOLO_GREEN);
  if (glowCtx) {
    glowCtx.save();
    glowCtx.globalAlpha = 0.6 * step.level;
    glowCtx.drawImage(holoGreen, 0, 0, width, height);
    glowCtx.restore();
  }
  if (compositor && holoMask) {
    let over: OffscreenCanvas | null = null;
    if (holoFace || landmarks) {
      over = holoOverlay;
      sizeTo(holoOverlay, width, height);
      holoOverlayCtx.clearRect(0, 0, width, height);
      drawHoloDecor(holoOverlayCtx, landmarks);
    }
    compositor.holo({
      mask: holoMask,
      maskWidth: holoMaskSize.width,
      maskHeight: holoMaskSize.height,
      over,
      level: step.level,
      shift: width / 320,
      morph: holoMorphK,
      sweep: holoSweep(t),
      box: holoBox,
      glitch: holoGlitch(t, width, height),
    });
    holoQueued = true;
  } else {
    const g = holoLayerCtx;
    sizeTo(holoLayer, width, height);
    g.clearRect(0, 0, width, height);
    g.drawImage(cutMask, 0, 0, width, height);
    // A faint green trace of the person inside the silhouette, so the face and hands still read.
    g.globalCompositeOperation = "source-atop";
    g.globalAlpha = 0.15;
    g.drawImage(frame, 0, 0, width, height);
    g.globalAlpha = 0.12;
    g.fillStyle = HOLO_GREEN;
    g.fillRect(0, 0, width, height);
    g.globalAlpha = 1;
    drawHoloDecor(g, null);
    g.globalCompositeOperation = "lighter";
    g.drawImage(holoGreen, 0, 0, width, height);
    g.globalCompositeOperation = "source-over";
    ctx.save();
    ctx.globalAlpha = step.level;
    ctx.fillStyle = "rgba(14, 18, 50, 0.6)";
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(holoLayer, 0, 0);
    if (landmarks) drawHoloDecor(ctx, landmarks, false);
    ctx.restore();
  }
  drawMs += performance.now() - start;
  holoMs.push(drawMs);
}

// The clouds on the chest (unless clouds is false) and, given landmarks, the glowing ringed eyes.
function drawHoloDecor(g: OffscreenCanvasRenderingContext2D, landmarks: NormalizedLandmark[] | null, clouds = true) {
  const { width, height } = canvas;
  if (clouds && holoFace) {
    const sprite = (cloudSprite ??= makeCloudSprite());
    const aspect = sprite.height / sprite.width;
    const alpha = g.globalAlpha;
    g.globalAlpha = 0.9 * alpha;
    for (const { x, y, size } of cloudSpots(holoFace, width, height)) {
      g.drawImage(sprite, x - size / 2, y - (size * aspect) / 2, size, size * aspect);
    }
    g.globalAlpha = alpha;
  }
  if (landmarks) {
    drawIrisGlow(landmarks, 1, HOLO_EYE, g);
    for (const eye of sharinganEyes(landmarks, width, height, 1)) drawRingEye(eye, g);
  }
}

// The reaper seal: the room turns to a teal night and ghost flames gather; a giant oni rises behind the
// person holding its white veil open, ten hands reach out of the veil, grab the soul and pull it up in a
// spiralling blue stream as the person greys and fades, leaving the empty room. On the recast the oni returns
// with its veil closed, opens it, the soul descends into the person's place and the person forms from it.
const REAPER_LITE_MS = 8;
const REAPER_FLAMES = 8;
const REAPER_FLAMES_LITE = 4;
const GHOST_FILL = "230, 220, 242";
const VEIL = "240, 242, 246";
const VEIL_FOLD = "140, 148, 162";
const HAIR = "236, 240, 226";
const ONI_SKIN = "59, 64, 77";
const ONI_DARK = "34, 37, 46";
const HORN = "74, 30, 30";
const GHOST_LINE = "42, 40, 56";
const REAPER_EYE = "191, 244, 255";
const BEAD = "217, 180, 90";
const FLAME_CORE = "255, 230, 242";
const FLAME_EDGE = "230, 160, 210";
const SOUL_BLUE = "40, 120, 255";
const STREAM_CORE = "200, 235, 255";

function resetReaper() {
  reaperAt = null;
  sizeTo(reaperPerson, 1, 1);
  sizeTo(reaperGhost, 1, 1);
  sizeTo(reaperFront, 1, 1);
  sizeTo(reaperProps, 1, 1);
  sizeTo(reaperGlow, 1, 1);
  compositor?.releaseReaper();
  reaperT0 = null;
}

function drawReaper(frame: VideoFrame, t: number, state: VanishState, step: ReaperStep) {
  const { width, height } = canvas;
  // The room under the fading person; VANISHED is the room alone (a background picture is already there).
  if (step.body < 1 && hasPlate() && !(state === "VANISHED" && pictureOn())) ctx.drawImage(matchedPlate(), 0, 0, width, height);
  const busy = step.mood > 0 || step.flames > 0 || step.ghost > 0 || step.glow > 0;
  if (!busy || !segmenter) return;
  let masked = false;
  // Before the ghost the person is still the live frame, already under the night: no cut-out needed.
  const person = step.body > 0 && (step.ghost > 0 || step.body < 1 || step.drain > 0);
  if (person || step.glow > 0 || !reaperAt) {
    try {
      segmentMask(frame, t, (confidence, mask, raw) => {
        const { width: w, height: h } = mask;
        sizeTo(cutMask, w, h);
        // Over a background picture the smoothed edge lags a moving person and lets the real room show: cut raw.
        cutPixels = cutoutAlpha(pictureOn() ? raw : confidence, cutPixels);
        cutMaskCtx.putImageData(new ImageData(cutPixels, w, h), 0, 0);
        personAt = personBox(confidence, w, h);
        // The room photo takes the light of the moment the person leaves it.
        if (hasPlate()) readGain(confidence, mask, GAIN_REBUILD_MS);
        masked = true;
      });
    } catch (err) {
      logError(`segmenter failed, reaper seal off: ${err}`);
      dispose(segmenter);
      segmenter = null;
    }
  }
  // The anchors follow the person through the charge, then hold for the whole seal and the way back.
  if (masked && (state === "CHARGING" || !reaperAt)) {
    const landmarks = faceLandmarks(frame, t);
    const box = personAt && { x0: personAt.x0 * width, y0: personAt.y0 * height, x1: personAt.x1 * width, y1: personAt.y1 * height };
    const face = landmarks && { chinX: landmarks[152].x * width, chinY: landmarks[152].y * height, height: (landmarks[152].y - landmarks[10].y) * height };
    reaperAt = reaperAnchors(face, box, width, height) ?? reaperAt;
  }
  if (!reaperAt) return;
  const start = performance.now();
  reaperT0 ??= t;
  const { chest, hood, veil, height: tall } = reaperAt;
  const hw = tall * HOOD_WIDTH;
  // GL grades and lights the room and the person in the reaper pass; 2D grades them here.
  const gl = glReveal() && compositor;
  boltCount = 0;
  if (step.mood > 0 && !gl) nightMood(ctx, width, height, step.mood);
  // In GL the oni's props (beads included) go on an overlay over the oni, out of the night grade.
  let props = ctx;
  if (gl) {
    sizeTo(reaperProps, width, height);
    reaperPropsCtx.clearRect(0, 0, width, height);
    props = reaperPropsCtx;
  }
  const oni = step.ghost > 0 ? drawOni(t, hood, hw, step, gl || null) : null;
  // The person back in front of the ghost, in the night's light, greying, fading out.
  // A frame the segmenter returned no mask for reuses the last one, so the fading person does not blink out.
  const personShown = person && (masked || cutMask.width > 1);
  if (personShown) {
    const g = reaperPersonCtx;
    sizeTo(reaperPerson, width, height);
    g.globalCompositeOperation = "copy";
    g.drawImage(frame, 0, 0, width, height);
    if (step.drain > 0) {
      g.globalCompositeOperation = "color";
      g.globalAlpha = step.drain;
      g.fillStyle = "rgb(128, 128, 128)";
      g.fillRect(0, 0, width, height);
      g.globalAlpha = 1;
    }
    if (step.mood > 0 && !gl) nightMood(g, width, height, step.mood);
    // After the blends, which also paint the empty pixels.
    g.globalCompositeOperation = "destination-in";
    g.drawImage(cutMask, 0, 0, width, height);
    g.globalCompositeOperation = "source-over";
    if (!gl) {
      ctx.save();
      ctx.globalAlpha = step.body;
      ctx.drawImage(reaperPerson, 0, 0);
      ctx.restore();
    }
  }
  let front = ctx;
  if (gl) {
    sizeTo(reaperFront, width, height);
    reaperFrontCtx.clearRect(0, 0, width, height);
    front = reaperFrontCtx;
  }
  const soulAt = soulPoint(chest, veil, step.soul);
  if (step.hands > 0) drawSoulHands(front, t, hood, soulAt, hw, step.hands, step.soul);
  if (gl && step.glow > 0) {
    sizeTo(reaperGlow, width, height);
    reaperGlowCtx.clearRect(0, 0, width, height);
  }
  if (step.glow > 0) drawSoul(gl ? reaperGlowCtx : front, !!gl, t, state, chest, veil, reaperAt.top, hw, step, masked || cutMask.width > 1);
  if (step.flames > 0) drawGhostFlames(front, t, width, height, step.flames);
  if (gl) {
    // The reaper draws the person itself once the oni shows or the body changes: the base must be the room.
    reaperQueued = step.ghost > 0 || step.body < 1 || step.drain > 0 ? "oni" : "night";
    reaperFallback = () => {
      if (step.mood > 0) nightMood(ctx, width, height, step.mood);
      if (step.ghost > 0) drawOni(t, hood, hw, step, null);
      if (personShown) {
        const g = reaperPersonCtx;
        if (step.mood > 0) {
          nightMood(g, width, height, step.mood);
          g.globalCompositeOperation = "destination-in";
          g.drawImage(cutMask, 0, 0, width, height);
          g.globalCompositeOperation = "source-over";
        }
        ctx.save();
        ctx.globalAlpha = step.body;
        ctx.drawImage(reaperPerson, 0, 0);
        ctx.restore();
      }
      ctx.drawImage(reaperFront, 0, 0);
      if (step.glow > 0) {
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        ctx.drawImage(reaperGlow, 0, 0);
        ctx.restore();
      }
    };
    if (boltCount) gl.bolt(boltBuf, boltCount);
    gl.reaper({
      mood: step.mood,
      person: personShown ? reaperPerson : null,
      body: step.body,
      front: reaperFront,
      lights: reaperLights(step, reaperAt, soulAt, width),
      oni,
      props: oni ? reaperProps : null,
      glow: step.glow > 0 ? reaperGlow : null,
    });
  }
  reaperMs.push(performance.now() - start);
}

// A pale teal multiply, then a dark blue veil: the room under a night sky.
function nightMood(g: OffscreenCanvasRenderingContext2D, width: number, height: number, mood: number) {
  g.save();
  g.globalCompositeOperation = "multiply";
  g.fillStyle = `rgba(150, 215, 215, ${mood})`;
  g.fillRect(0, 0, width, height);
  g.globalCompositeOperation = "source-over";
  g.fillStyle = `rgba(5, 15, 35, ${0.3 * mood})`;
  g.fillRect(0, 0, width, height);
  g.restore();
}

const wrap01 = (v: number) => ((v % 1) + 1) % 1;

// The oni's veil: held at two corners by its hands, its top edge sagging behind the neck, its sides draping
// down past the frame bottom, flaring as it spreads.
function traceVeil(g: OffscreenCanvasRenderingContext2D, x: number, y: number, hw: number, bottom: number, left: Point, right: Point, spread: number) {
  g.beginPath();
  // The cloak's top edge, as the shader draws it: draped from each held corner to the neck.
  const out = (right.x - left.x) / 2 / hw;
  for (let i = 0; i <= 24; i++) {
    const corner = i < 12 ? left : right;
    const ax = out * Math.abs(1 - i / 12);
    const px = x + Math.sign(i - 12) * ax * hw;
    const py = y + veilTopEdge(ax, out, (corner.y - y) / hw) * hw;
    if (i === 0) g.moveTo(px, py);
    else g.lineTo(px, py);
  }
  g.bezierCurveTo(right.x + hw * 0.6 * spread, right.y + hw * 2, right.x + hw * (0.2 + spread), bottom - hw * 2, right.x + hw * spread, bottom);
  g.lineTo(left.x - hw * spread, bottom);
  g.bezierCurveTo(left.x - hw * (0.2 + spread), bottom - hw * 2, left.x - hw * 0.6 * spread, left.y + hw * 2, left.x, left.y);
  g.closePath();
}

// The veil corners, from held together at the chest (0) to thrown wide (1).

// A giant oni of our own: a white cloak held open by two pale clawed arms, a mane of long wild white hair, a long
// dark slate face with cold slit eyes and a grim fanged mouth, two short curved dark horns. The veil's body is
// filled at half size (soft), its edge and folds drawn at full size.
// The oni rising behind the person. In GL it is a pose for the oni shader, and its held props (the sash
// blade, the bead chains, the arms at the veil corners) go to their own overlay; in 2D it is drawn here.
function drawOni(t: number, head: Point, hw: number, step: ReaperStep, gl: Compositor | null): OniPose | null {
  const { width, height } = canvas;
  const rise = 1 - (1 - step.ghost) ** 2;
  const x = head.x;
  const y = head.y + (1 - rise) * hw * 2;
  const bottom = Math.max(height + hw, y + hw * 8);
  const sway = Math.sin(t * 0.0012);
  const [left, right] = veilCorners(step.veil, sway).map((c) => ({ x: x + c.x * hw, y: y + c.y * hw }));
  if (gl) {
    const g = reaperPropsCtx;
    g.save();
    g.globalAlpha = step.ghost;
    drawSashBlade(g, x, y, hw);
    if (step.beads > 0) drawBeads(g, t, x, y, hw, step.veil, step.beads);
    drawVeilArms(g, { x, y }, hw, left, right);
    g.restore();
    return { x, y, hw, ghost: step.ghost, veil: step.veil, sway, bottom, t: t - (reaperT0 ?? t), glow: step.glow, held: step.held, lite: reaperLite };
  }
  const half = reaperGhostCtx;
  sizeTo(reaperGhost, Math.ceil(width / 2), Math.ceil(height / 2));
  half.setTransform(1, 0, 0, 1, 0, 0);
  half.clearRect(0, 0, reaperGhost.width, reaperGhost.height);
  half.setTransform(0.5, 0, 0, 0.5, 0, 0);
  const body = half.createLinearGradient(0, y, 0, bottom);
  body.addColorStop(0, `rgba(${VEIL}, 0.7)`);
  body.addColorStop(0.6, `rgba(${VEIL}, 0.45)`);
  body.addColorStop(1, `rgba(${VEIL}, 0.25)`);
  half.fillStyle = body;
  traceVeil(half, x, y, hw, bottom, left, right, step.veil);
  half.fill();
  ctx.save();
  ctx.globalAlpha = step.ghost;
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(reaperGhost, 0, 0, width, height);
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  ctx.strokeStyle = `rgba(${GHOST_LINE}, 0.55)`;
  ctx.lineWidth = Math.max(1.5, hw * 0.025);
  traceVeil(ctx, x, y, hw, bottom, left, right, step.veil);
  ctx.stroke();
  // Broad grey folds sweeping down and out from each held corner.
  ctx.strokeStyle = `rgba(${VEIL_FOLD}, 0.55)`;
  ctx.lineWidth = Math.max(2, hw * 0.07);
  ctx.beginPath();
  for (const [corner, s] of [[left, -1], [right, 1]] as [Point, number][]) {
    for (let k = 0; k < 4; k++) {
      const from = lerpPoint(corner, { x: x + s * hw * 0.9, y: y + hw * 1.5 }, 0.15 + 0.2 * k);
      const drop = hw * (2.5 + 1.5 * k);
      ctx.moveTo(from.x, from.y + hw * 0.3);
      ctx.quadraticCurveTo(from.x + s * hw * (0.8 + 0.4 * k) * (0.3 + step.veil), from.y + drop * 0.6, from.x + s * hw * (0.4 + 0.5 * k) * step.veil, from.y + drop);
    }
  }
  ctx.stroke();
  drawOniHair(t, x, y, hw);
  drawSashBlade(ctx, x, y, hw);
  drawOniFace(x, y, hw);
  if (step.beads > 0) drawBeads(ctx, t, x, y, hw, step.veil, step.beads);
  drawVeilArms(ctx, { x, y }, hw, left, right);
  ctx.restore();
  return null;
}

// Long wild white hair: tapered strands from the crown, spiking up on top and falling past the shoulders on
// the sides, swaying.
function drawOniHair(t: number, x: number, y: number, hw: number) {
  const strands = reaperLite ? 16 : 28;
  ctx.fillStyle = `rgba(${HAIR}, 0.95)`;
  ctx.strokeStyle = `rgba(${GHOST_LINE}, 0.45)`;
  ctx.lineWidth = Math.max(1, hw * 0.012);
  for (let i = 0; i < strands; i++) {
    const strand = hairStrand(i, strands, t);
    const at = (p: Point) => ({ x: x + p.x * hw, y: y + p.y * hw });
    const root = at(strand.root);
    const bend = at(strand.bend);
    const tip = at(strand.tip);
    const w = hw * 0.13;
    const d = Math.hypot(tip.x - root.x, tip.y - root.y) || 1;
    const nx = -(tip.y - root.y) / d;
    const ny = (tip.x - root.x) / d;
    ctx.beginPath();
    ctx.moveTo(root.x + nx * w, root.y + ny * w);
    ctx.quadraticCurveTo(bend.x + nx * w * 0.6, bend.y + ny * w * 0.6, tip.x, tip.y);
    ctx.quadraticCurveTo(bend.x - nx * w * 0.6, bend.y - ny * w * 0.6, root.x - nx * w, root.y - ny * w);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
}

// A long dark slate face tapering to a pointed chin, ridges down the jaw, two cold slanted slit eyes, a grim
// mouth with small fangs, two short horns curving up and out from the brow.
function drawOniFace(x: number, y: number, hw: number) {
  ctx.fillStyle = `rgb(${ONI_SKIN})`;
  ctx.strokeStyle = `rgba(${ONI_DARK}, 0.9)`;
  ctx.lineWidth = Math.max(1.2, hw * 0.02);
  ctx.beginPath();
  ctx.moveTo(x, y - hw * 0.85);
  ctx.bezierCurveTo(x + hw * 0.6, y - hw * 0.85, x + hw * 0.62, y + hw * 0.3, x + hw * 0.35, y + hw * 0.85);
  ctx.quadraticCurveTo(x + hw * 0.15, y + hw * 1.25, x, y + hw * 1.3);
  ctx.quadraticCurveTo(x - hw * 0.15, y + hw * 1.25, x - hw * 0.35, y + hw * 0.85);
  ctx.bezierCurveTo(x - hw * 0.62, y + hw * 0.3, x - hw * 0.6, y - hw * 0.85, x, y - hw * 0.85);
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  for (let k = 0; k < 4; k++) {
    const ry = y + hw * (0.35 + 0.2 * k);
    const rw = hw * (0.42 - 0.08 * k);
    ctx.moveTo(x - rw, ry);
    ctx.quadraticCurveTo(x, ry + hw * 0.08, x + rw, ry);
  }
  ctx.stroke();
  for (const s of [-1, 1]) {
    // Horn.
    const bx = x + s * hw * 0.32;
    const by = y - hw * 0.7;
    ctx.fillStyle = `rgb(${HORN})`;
    ctx.beginPath();
    ctx.moveTo(bx - s * hw * 0.1, by);
    // Short, so the tips (1.1 hw above the head) stay inside the frame at the top margin.
    ctx.quadraticCurveTo(bx + s * hw * 0.05, by - hw * 0.3, bx + s * hw * 0.42, by - hw * 0.4);
    ctx.quadraticCurveTo(bx + s * hw * 0.15, by - hw * 0.2, bx + s * hw * 0.12, by + hw * 0.02);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // Eye: a cold slit with a glow.
    const ex = x + s * hw * 0.24;
    const ey = y - hw * 0.1;
    const glow = ctx.createRadialGradient(ex, ey, 0, ex, ey, hw * 0.28);
    glow.addColorStop(0, `rgba(${REAPER_EYE}, 0.75)`);
    glow.addColorStop(1, `rgba(${REAPER_EYE}, 0)`);
    ctx.fillStyle = glow;
    ctx.fillRect(ex - hw * 0.28, ey - hw * 0.28, hw * 0.56, hw * 0.56);
    ctx.fillStyle = "rgba(240, 252, 255, 0.95)";
    ctx.beginPath();
    ctx.ellipse(ex, ey, hw * 0.12, hw * 0.03, s * 0.3, 0, Math.PI * 2);
    ctx.fill();
  }
  // Mouth and fangs.
  const my = y + hw * 0.62;
  ctx.strokeStyle = `rgb(${ONI_DARK})`;
  ctx.lineWidth = Math.max(1.5, hw * 0.035);
  ctx.beginPath();
  ctx.moveTo(x - hw * 0.25, my - hw * 0.03);
  ctx.quadraticCurveTo(x, my + hw * 0.05, x + hw * 0.25, my - hw * 0.03);
  ctx.stroke();
  ctx.fillStyle = "rgba(245, 245, 240, 0.95)";
  ctx.beginPath();
  for (const fx of [-0.15, -0.06, 0.06, 0.15]) {
    const tipDown = Math.abs(fx) > 0.1 ? 1 : -1;
    const fy = my + hw * 0.01;
    ctx.moveTo(x + (fx - 0.03) * hw, fy);
    ctx.lineTo(x + (fx + 0.03) * hw, fy);
    ctx.lineTo(x + fx * hw, fy + tipDown * hw * 0.09);
    ctx.closePath();
  }
  ctx.fill();
}

// A dark cord across the veil below the face, a short blade tucked into it at a slant: wrapped grip, round
// guard, a pale steel blade with a bright edge.
function drawSashBlade(g: OffscreenCanvasRenderingContext2D, x: number, y: number, hw: number) {
  g.save();
  g.lineCap = "round";
  g.strokeStyle = `rgb(${HORN})`;
  g.lineWidth = Math.max(2, hw * 0.07);
  g.beginPath();
  g.moveTo(x - hw * 1.5, y + hw * 2.0);
  g.quadraticCurveTo(x, y + hw * 2.35, x + hw * 1.5, y + hw * 2.1);
  g.stroke();
  g.translate(x + hw * 0.45, y + hw * 2.2);
  g.rotate(-0.55);
  g.lineWidth = Math.max(1, hw * 0.015);
  g.strokeStyle = `rgba(${ONI_DARK}, 0.9)`;
  // Grip, wrapped.
  g.fillStyle = `rgb(${ONI_DARK})`;
  g.fillRect(-hw * 0.5, -hw * 0.05, hw * 0.45, hw * 0.1);
  g.strokeStyle = "rgba(200, 190, 170, 0.6)";
  g.beginPath();
  for (let k = 1; k < 5; k++) {
    g.moveTo(-hw * 0.5 + k * hw * 0.09, -hw * 0.05);
    g.lineTo(-hw * 0.5 + k * hw * 0.09 + hw * 0.04, hw * 0.05);
  }
  g.stroke();
  // Guard.
  g.fillStyle = `rgb(${HORN})`;
  g.beginPath();
  g.ellipse(-hw * 0.04, 0, hw * 0.035, hw * 0.1, 0, 0, Math.PI * 2);
  g.fill();
  // Blade.
  const steel = g.createLinearGradient(0, -hw * 0.05, 0, hw * 0.05);
  steel.addColorStop(0, "rgb(235, 240, 245)");
  steel.addColorStop(1, "rgb(150, 158, 170)");
  g.fillStyle = steel;
  g.strokeStyle = `rgba(${ONI_DARK}, 0.8)`;
  g.beginPath();
  g.moveTo(0, -hw * 0.045);
  g.lineTo(hw * 0.95, -hw * 0.035);
  g.quadraticCurveTo(hw * 1.1, -hw * 0.02, hw * 1.15, hw * 0.04);
  g.lineTo(0, hw * 0.045);
  g.closePath();
  g.fill();
  g.stroke();
  g.restore();
}

// One curved black talon at a fingertip, hooking toward the bend side.
function drawTalon(g: OffscreenCanvasRenderingContext2D, at: Point, len: number, angle: number, side: number) {
  g.save();
  g.translate(at.x, at.y);
  g.rotate(angle);
  g.fillStyle = "rgb(12, 12, 16)";
  g.beginPath();
  g.moveTo(0, -len * 0.18);
  g.quadraticCurveTo(len * 0.8, -len * 0.15, len, side * len * 0.4);
  g.quadraticCurveTo(len * 0.6, len * 0.05, 0, len * 0.18);
  g.closePath();
  g.fill();
  g.restore();
}

// The two arms holding the veil open, from the shoulders out to the corners, gripping the cloth.
function drawVeilArms(g: OffscreenCanvasRenderingContext2D, head: Point, hw: number, left: Point, right: Point) {
  for (const [corner, side] of [[left, -1], [right, 1]] as [Point, number][]) {
    const { shoulder, elbow, wrist } = cornerArm(head, hw, corner, side);
    drawArm(g, shoulder, elbow, wrist, hw, 1, -side);
  }
}

// Gold bead chains slung across the cloak (beadChain), swaying slowly: one path for the beads and one for
// their highlights.
function drawBeads(g: OffscreenCanvasRenderingContext2D, t: number, x: number, y: number, hw: number, veil: number, beads: number) {
  const r = Math.max(2, hw * 0.05);
  const gap = Math.max(6, r * (reaperLite ? 5 : 2.6));
  const shine = new Path2D();
  g.save();
  g.globalAlpha = 0.85 * beads;
  g.beginPath();
  for (let k = 0; k < (reaperLite ? 2 : 3); k++) {
    const c = beadChain(k, veil);
    const sway = Math.sin(t * 0.0008 + k * 1.7) * 0.15;
    const x0 = x + c.from.x * hw;
    const x1 = x + c.to.x * hw;
    const y0 = y + c.from.y * hw;
    const n = Math.max(2, Math.ceil((x1 - x0) * 1.2 / gap));
    for (let i = 0; i <= n; i++) {
      const u = i / n;
      const lift = Math.sin(Math.PI * u);
      const bx = x0 + (x1 - x0) * u + sway * hw * lift;
      const by = y0 + c.sag * hw * lift;
      g.moveTo(bx + r, by);
      g.arc(bx, by, r, 0, Math.PI * 2);
      shine.moveTo(bx - r * 0.35 + r * 0.35, by - r * 0.35);
      shine.arc(bx - r * 0.35, by - r * 0.35, r * 0.35, 0, Math.PI * 2);
    }
  }
  g.fillStyle = `rgb(${BEAD})`;
  g.fill();
  g.fillStyle = "rgba(255, 244, 210, 0.8)";
  g.fill(shine);
  g.restore();
}

// Ten hands out of the veil: pale see-through forearms from points around and behind the person, their
// dark clawed hands closing on a ring around the soul, so they drag it up as it rises.
function drawSoulHands(g: OffscreenCanvasRenderingContext2D, t: number, hood: Point, soul: Point, hw: number, reach: number, soulOut: number) {
  const grip = handGrip(reach, soulOut);
  g.save();
  g.lineJoin = "round";
  g.lineCap = "round";
  armShoulders(hood, hw, reaperLite).forEach((from, i) => {
    // Each hand grabs its own side of the soul, the low arms a little lower.
    const grab = { x: soul.x + (from.x - hood.x) * 0.35, y: soul.y + (from.y - hood.y - 2 * hw) * 0.3 };
    const span = Math.hypot(grab.x - from.x, grab.y - from.y);
    if (reach * span < 1) return;
    // A slow waver on the target keeps the reaching arms alive.
    const target = lerpPoint(from, grab, reach);
    target.y += Math.sin(t * 0.003 + i * 1.3) * hw * 0.1 * (1 - grip);
    // The arm stretches out of the veil as it reaches, its elbow out on its own side (fixed per arm, so it
    // never flips as the soul passes under the shoulder): sagging below the line on an inward reach.
    const bend = from.x < hood.x ? 1 : -1;
    const bone = 0.55 * reach * span;
    const { elbow, wrist } = armJoints(from, target, bone, bone, bend);
    drawArm(g, from, elbow, wrist, hw, grip, bend);
  });
  g.restore();
}

// A pale see-through ghost arm through its joints, its palm and three fingers of three joints curling by
// the grip, each ending in a black talon hooking toward the bend side.
function drawArm(g: OffscreenCanvasRenderingContext2D, from: Point, elbow: Point, wrist: Point, hw: number, grip: number, bend: number) {
  g.save();
  g.lineJoin = "round";
  g.lineCap = "round";
  const limb = (points: Point[], width: number) => {
    g.beginPath();
    points.forEach((p, k) => (k ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)));
    g.lineWidth = width + Math.max(2, hw * 0.03);
    g.strokeStyle = `rgba(${GHOST_LINE}, 0.45)`;
    g.stroke();
    g.lineWidth = width;
    g.strokeStyle = `rgba(${GHOST_FILL}, 0.5)`;
    g.stroke();
  };
  limb([from, elbow, wrist], hw * 0.14);
  // The palm, then three fingers of three joints curling by the grip, each ending in a claw.
  const dir = Math.atan2(wrist.y - elbow.y, wrist.x - elbow.x);
  const palm = { x: wrist.x + Math.cos(dir) * hw * 0.1, y: wrist.y + Math.sin(dir) * hw * 0.1 };
  limb([wrist, palm], hw * 0.13);
  for (let f = -1; f <= 1; f++) {
    let angle = dir + f * 0.35;
    let at = { x: palm.x + Math.cos(angle) * hw * 0.04, y: palm.y + Math.sin(angle) * hw * 0.04 };
    const points = [palm, at];
    GRIP_BENDS.forEach((curl, k) => {
      angle += grip * curl * bend;
      at = { x: at.x + Math.cos(angle) * hw * FINGER_BONES[k], y: at.y + Math.sin(angle) * hw * FINGER_BONES[k] };
      points.push(at);
    });
    limb(points, hw * 0.035);
    drawTalon(g, at, hw * 0.07, angle, bend);
  }
  g.restore();
}

const lerpPoint = (a: Point, b: Point, k: number): Point => ({ x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k });

// The soul: the person's cut-out in glowing blue, blurred, at 0.7 scale on its path, and a stream of wisps
// swinging on moving noise from where it left (the chest, or the veil on the way back): bolts in GL, strokes in 2D.
function drawSoul(g: OffscreenCanvasRenderingContext2D, gl: boolean, t: number, state: VanishState, chest: Point, veil: Point, top: number, hw: number, step: ReaperStep, masked: boolean) {
  const { width, height } = canvas;
  const p = soulPoint(chest, veil, step.soul);
  const from = state === "REAPPEAR" ? veil : chest;
  const alpha = 0.9 * step.glow;
  const span = Math.hypot(p.x - from.x, p.y - from.y);
  g.save();
  g.globalCompositeOperation = "lighter";
  g.lineCap = "round";
  if (span > hw * 0.2) {
    const strands = wispStrands(from, p, hw, t - (reaperT0 ?? t), reaperLite ? 3 : 5);
    const widths = new Array<number>(12).fill(WISP_WIDTH * hw);
    strands.forEach((points, s) => {
      if (gl) queuePolyline(points, widths, 12, alpha, 3);
      else {
        const path = new Path2D();
        points.forEach((q, k) => (k ? path.lineTo(q.x, q.y) : path.moveTo(q.x, q.y)));
        g.lineWidth = hw * 0.2;
        g.strokeStyle = `rgba(${SOUL_BLUE}, ${0.2 * alpha})`;
        g.stroke(path);
        g.lineWidth = Math.max(1.5, WISP_WIDTH * hw);
        g.strokeStyle = `rgba(${STREAM_CORE}, ${alpha})`;
        g.stroke(path);
      }
      // The core strand feeds the bloom.
      const e = s === 0 ? glow() : null;
      if (e) {
        e.lineCap = "round";
        e.lineWidth = Math.max(1.5, WISP_WIDTH * hw);
        e.strokeStyle = `rgba(${STREAM_CORE}, ${alpha})`;
        e.beginPath();
        points.forEach((q, k) => (k ? e.lineTo(q.x, q.y) : e.moveTo(q.x, q.y)));
        e.stroke();
      }
    });
  }
  const halo = g.createRadialGradient(p.x, p.y, 0, p.x, p.y, hw * 2);
  halo.addColorStop(0, `rgba(${STREAM_CORE}, ${0.6 * alpha})`);
  halo.addColorStop(0.35, `rgba(${SOUL_BLUE}, ${0.45 * alpha})`);
  halo.addColorStop(1, `rgba(${SOUL_BLUE}, 0)`);
  g.fillStyle = halo;
  g.fillRect(p.x - hw * 2, p.y - hw * 2, hw * 4, hw * 4);
  glowDisc(p.x, p.y, hw * 0.5, STREAM_CORE, 0.6 * alpha);
  if (masked) {
    // Scaled about its own chest, which rides the soul's path, shrinking into the belly: a wide deep-blue
    // cloud, then a white-hot core.
    const scale = soulScale(step.soul, chest.y, top, hw);
    const place = () => g.drawImage(reaperPale, p.x - chest.x * scale, p.y - chest.y * scale, width * scale, height * scale);
    blueCutout(8, SOUL_BLUE);
    g.globalAlpha = alpha;
    place();
    // Lite keeps one cloud pass and no separate core blur.
    if (!reaperLite) {
      place();
      blueCutout(1.5, STREAM_CORE);
      g.globalAlpha = 0.35 * alpha;
      place();
    }
    // Cloudy puffs drifting inside it.
    const puffs = reaperLite ? 5 : 9;
    g.globalAlpha = 1;
    for (let i = 0; i < puffs; i++) {
      const u = wrap01(i * 0.618 + t * 0.0003);
      const px = p.x + Math.sin(i * 2.4 + t * 0.001) * hw * 0.45;
      const py = p.y + (u - 0.3) * hw * 2.2;
      const r = hw * (0.25 + 0.2 * wrap01(i * 0.37));
      const puff = g.createRadialGradient(px, py, 0, px, py, r);
      puff.addColorStop(0, `rgba(240, 250, 255, ${0.55 * alpha * Math.sin(Math.PI * u)})`);
      puff.addColorStop(1, "rgba(240, 250, 255, 0)");
      g.fillStyle = puff;
      g.fillRect(px - r, py - r, 2 * r, 2 * r);
    }
  }
  g.restore();
}

// The cut-out, blurred at mask size and filled with one colour.
function blueCutout(blur: number, colour: string) {
  const { width: w, height: h } = cutMask;
  sizeTo(reaperPale, w, h);
  const k = reaperPaleCtx;
  k.globalCompositeOperation = "copy";
  k.filter = `blur(${blur}px)`;
  k.drawImage(cutMask, 0, 0);
  k.filter = "none";
  k.globalCompositeOperation = "source-in";
  k.fillStyle = `rgb(${colour})`;
  k.fillRect(0, 0, w, h);
  // The lower quarter fades out: the cut-out ends where the frame cut the person.
  const fade = k.createLinearGradient(0, h * 0.75, 0, h);
  fade.addColorStop(0, "rgba(0, 0, 0, 0)");
  fade.addColorStop(1, "rgba(0, 0, 0, 1)");
  k.globalCompositeOperation = "destination-out";
  k.fillStyle = fade;
  k.fillRect(0, h * 0.75, w, h * 0.25);
  k.globalCompositeOperation = "source-over";
}

// A pale pink-white teardrop flame, tail up, glowing.
function ghostFlame(g: OffscreenCanvasRenderingContext2D, x: number, y: number, r: number, alpha: number) {
  const flame = g.createRadialGradient(x, y, 0, x, y, r * 1.6);
  flame.addColorStop(0, `rgba(${FLAME_CORE}, ${alpha})`);
  flame.addColorStop(0.5, `rgba(${FLAME_EDGE}, ${0.6 * alpha})`);
  flame.addColorStop(1, `rgba(${FLAME_EDGE}, 0)`);
  g.fillStyle = flame;
  g.beginPath();
  g.moveTo(x, y - r * 2.4);
  g.bezierCurveTo(x + r * 0.5, y - r * 1.4, x + r * 1.1, y - r * 0.6, x + r, y);
  g.arc(x, y, r, 0, Math.PI);
  g.bezierCurveTo(x - r * 1.1, y - r * 0.6, x - r * 0.5, y - r * 1.4, x, y - r * 2.4);
  g.fill();
}

// Ghost flames drifting up and flickering along both sides of the frame.
function drawGhostFlames(g: OffscreenCanvasRenderingContext2D, t: number, width: number, height: number, flames: number) {
  const n = reaperLite ? REAPER_FLAMES_LITE : REAPER_FLAMES;
  g.save();
  for (let i = 0; i < n; i++) {
    const left = i % 2 === 0;
    const u = wrap01(i * 0.381 - t * 0.00004 * (1 + (i % 3) * 0.3));
    const x = (left ? 0.04 + 0.14 * wrap01(i * 0.53) : 0.82 + 0.14 * wrap01(i * 0.71)) * width + Math.sin(t * 0.0011 + i) * width * 0.01;
    const y = (1.1 - 1.2 * u) * height;
    const r = height * (0.025 + 0.02 * wrap01(i * 0.29)) * (1 + 0.08 * Math.sin(t * 0.012 + i * 2));
    ghostFlame(g, x, y, r, 0.85 * flames);
  }
  g.restore();
}

// A cloud emblem outline in pale white with one curl inside, drawn once; lobes are circles in cloud units.
const CLOUD_LOBES: [number, number, number][] = [[-0.6, 0.15, 0.36], [-0.2, -0.2, 0.42], [0.3, -0.12, 0.4], [0.68, 0.18, 0.3], [0.05, 0.22, 0.38]];
function makeCloudSprite(): OffscreenCanvas {
  const unit = 110;
  const line = 0.07;
  const sprite = new OffscreenCanvas(240, 150);
  const g = sprite.getContext("2d")!;
  g.translate(120, 75);
  g.scale(unit, unit);
  const lobes = (grow: number) => {
    g.beginPath();
    for (const [x, y, r] of CLOUD_LOBES) {
      g.moveTo(x + r + grow, y);
      g.arc(x, y, r + grow, 0, Math.PI * 2);
    }
    g.fill();
  };
  g.fillStyle = "rgb(240, 240, 255)";
  lobes(line);
  g.globalCompositeOperation = "destination-out";
  lobes(0);
  g.globalCompositeOperation = "source-over";
  g.strokeStyle = "rgb(240, 240, 255)";
  g.lineWidth = line * 0.85;
  g.lineCap = "round";
  g.beginPath();
  g.arc(-0.2, -0.15, 0.2, Math.PI * 0.6, Math.PI * 2.1);
  g.stroke();
  return sprite;
}

// The edge, softened and filled with one color or gradient at mask size.
function tintEdge(target: OffscreenCanvas, g: OffscreenCanvasRenderingContext2D, fill: string | CanvasGradient) {
  sizeTo(target, holoEdge.width, holoEdge.height);
  g.globalCompositeOperation = "copy";
  g.filter = "blur(0.6px)";
  g.drawImage(holoEdge, 0, 0);
  g.filter = "none";
  g.globalCompositeOperation = "source-in";
  g.fillStyle = fill;
  g.fillRect(0, 0, target.width, target.height);
  g.globalCompositeOperation = "source-over";
}

// A violet eye with dark purple rings around the pupil and a pale shine, clipped to the eye opening.
function drawRingEye(eye: SharinganEye, g: OffscreenCanvasRenderingContext2D = ctx) {
  const { x, y, radius: r } = eye;
  if (r < 1) return;
  g.save();
  g.beginPath();
  eye.contour.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)));
  g.closePath();
  g.clip();
  g.fillStyle = RING_EYE_FILL;
  g.fillRect(x - r * 4, y - r * 4, r * 8, r * 8);
  g.strokeStyle = RING_EYE_LINE;
  g.lineWidth = Math.max(1, r * 0.16);
  for (const ring of [0.45, 0.9, 1.4, 1.9, 2.4]) {
    g.beginPath();
    g.arc(x, y, r * ring, 0, Math.PI * 2);
    g.stroke();
  }
  g.fillStyle = RING_EYE_PUPIL;
  g.beginPath();
  g.arc(x, y, r * 0.22, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = RING_EYE_SHINE;
  g.beginPath();
  g.ellipse(x + r * 0.35, y - r * 0.6, r * 0.32, r * 0.13, -0.2, 0, Math.PI * 2);
  g.fill();
  g.restore();
}

const DUST_LITE_MS = 8;
// The dust grid: this many cells across, rows to the frame's aspect.
const DUST_GRID = 160;
const DUST_NOISE = 0.35;
const MOTES = 600;
const MOTES_LITE = 150;
const SPARKLES = 24;
const SPARKLES_LITE = 8;
// The cube's half side in the hands, as a share of the hand size.
const CUBE_IN_HANDS = 0.9;
// The cap on a glow's blur, in pixels: its cost grows with it.
const GLOW_MAX = 24;
const PUFF_SIZE = 128;
// A GL mote streaks from where it was this long ago.
const MOTE_STREAK_MS = 40;
// White glass with a pale pink edge, like the reference frames.
const GLASS_FACE = "255, 240, 248";
const GLASS_EDGE = "255, 225, 240";
const GLASS_GLOW = "rgba(255, 170, 210, 0.9)";
// The void left where the cube turned to dust.
const VOID_RGB = [6, 6, 14];
const CUBE_FACES = [[0, 1, 2, 3], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]];
// The boom's cloud: puffs around the middle, as [x, y, radius] shares of the ball's radius.
const BOOM_PUFFS = [[0, 0, 1], [-0.35, -0.2, 0.7], [0.4, -0.25, 0.65], [0.3, 0.35, 0.7], [-0.3, 0.35, 0.6], [0, -0.45, 0.55], [0.5, 0.1, 0.5]];

const INK_ARMS = 3;
const INK_TURNS = 1.25;
const INK_REACH = 0.8;
const INK_SPIN = 0.004;
// The wind: dark smoky ribbons with torn edges sweeping round the eye, streaked with fibres, and a ring of fine
// hatch lines, like the speed lines of a hand-drawn whirl.
const WIND_RIBBONS = 4;
const WIND_SPIN = 0.005;
const WIND_STEPS = 56;
const WIND_DEEP = "16, 16, 20";
const WIND_PALE = "72, 72, 80";
const WIND_RIM = "205, 205, 215";
const WIND_FIBRE = "22, 22, 26";
const HATCH_TICKS = 54;
// The ink arms start this many eye radii out.
const INK_FROM = 1.5;
// The eye seen through the mask, as a share of the hole.
const EYE_IN_HOLE = 0.85;
// The spiral mask: pale red lacquer with black carved grooves, lit from the top left. Never orange.
const LACQUER_LIGHT = "#F2A196";
const LACQUER_MID = "#D25A52";
const LACQUER_RIM = "#8C2C32";
const GROOVE = "#100306";
const GROOVE_SHADOW = "rgba(20, 0, 4, 0.75)";
const GROOVE_LIGHT = "rgba(255, 160, 140, 0.45)";
const MASK_HOLE = 1.7;
const MASK_TURNS = 3;
const MASK_REACH = 0.9;
// The groove's width as a share of the face width.
const MASK_GROOVE = 0.03;
const MASK_CHEEK = 50;
const GRAIN_SIZE = 96;
const EYE_SPIN = 0.003;
const PIVOT_FALLBACK = 0.02;
const PIVOT_HEAD = 0.35;

function resetVortex() {
  vortexPivot = null;
  vortexOutline = null;
  vortexCheek = null;
  vortexEye = null;
  vortexMasked = false;
  vortexSampleMs = -Infinity;
  vortexT0 = null;
}

// The face oval, the eye and the right cheek in canvas pixels, kept for the frames that run no face model.
function readVortexFace(landmarks: NormalizedLandmark[]) {
  const { width, height } = canvas;
  const px = landmarks.map((p) => ({ x: p.x * width, y: p.y * height }));
  vortexOutline = maskOutline(px);
  vortexCheek = px[MASK_CHEEK];
  const eyes = sharinganEyes(landmarks, width, height, 1);
  vortexPivot = pickPivot(eyes) ?? vortexPivot;
  vortexEye = eyes[1] ?? vortexEye;
}

const ovalContour = (c: Point, rx: number, ry: number): Point[] => Array.from({ length: 32 }, (_, i) => ({ x: c.x + rx * Math.cos((i * Math.PI) / 16), y: c.y + ry * Math.sin((i * Math.PI) / 16) }));

// The lacquer's grain: fine noise with faint horizontal brush streaks, tiled over the mask.
function grainTile(): OffscreenCanvas {
  if (lacquerGrain) return lacquerGrain;
  lacquerGrain = new OffscreenCanvas(GRAIN_SIZE, GRAIN_SIZE);
  const g = lacquerGrain.getContext("2d")!;
  const img = g.createImageData(GRAIN_SIZE, GRAIN_SIZE);
  let seed = 7;
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const streak = Array.from({ length: GRAIN_SIZE }, () => rand() - 0.5);
  for (let y = 0; y < GRAIN_SIZE; y++) {
    for (let x = 0; x < GRAIN_SIZE; x++) {
      const v = 128 + 70 * (rand() - 0.5) + 60 * streak[y];
      const i = (y * GRAIN_SIZE + x) * 4;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
      img.data[i + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  return lacquerGrain;
}

// A line carved into the lacquer: the lit lower wall, the shadowed upper wall, then the dark bottom.
function carve(g: OffscreenCanvasRenderingContext2D, path: Path2D, width: number) {
  const off = 0.35 * width;
  g.lineCap = "round";
  g.lineJoin = "round";
  g.save();
  g.translate(off, off);
  g.strokeStyle = GROOVE_LIGHT;
  g.lineWidth = 1.5 * width;
  g.stroke(path);
  g.restore();
  g.save();
  g.translate(-off, -off);
  g.strokeStyle = GROOVE_SHADOW;
  g.lineWidth = 1.4 * width;
  g.stroke(path);
  g.restore();
  g.strokeStyle = GROOVE;
  g.lineWidth = width;
  g.stroke(path);
}

// The spiral mask over the face: a red lacquer shell, shaded like a moulded surface, with grain, a gloss on the
// forehead and a dark hole at the left eye, one spiral groove carved around it and two carved marks on the right
// cheek. Drawn in g's pixels, scale times the canvas's.
function drawSpiralMask(g: OffscreenCanvasRenderingContext2D, scale: number, alpha: number) {
  if (!vortexOutline || !vortexPivot || alpha <= 0) return;
  const xs = vortexOutline.map((p) => p.x * scale);
  const ys = vortexOutline.map((p) => p.y * scale);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const faceW = x1 - x0;
  const faceR = (y1 - y0) / 2;
  const mid = { x: (x0 + x1) / 2, y: (y0 + y1) / 2 };
  const eye = { x: vortexPivot.x * scale, y: vortexPivot.y * scale };
  const hole = vortexPivot.radius * MASK_HOLE * scale;
  const groove = Math.max(1, MASK_GROOVE * faceW);
  const shell = new Path2D();
  xs.forEach((x, i) => (i ? shell.lineTo(x, ys[i]) : shell.moveTo(x, ys[i])));
  shell.closePath();
  g.save();
  g.globalAlpha = alpha;
  g.clip(shell);
  // The moulded shell: lit from the top left, falling into dark at the rim.
  const body = g.createRadialGradient(mid.x - 0.25 * faceW, mid.y - 0.3 * faceR, 0.05 * faceR, mid.x, mid.y, 1.15 * faceR);
  body.addColorStop(0, LACQUER_LIGHT);
  body.addColorStop(0.55, LACQUER_MID);
  body.addColorStop(1, LACQUER_RIM);
  g.fillStyle = body;
  g.fill(shell);
  // A dark ridge down the nose line and cheekbone shadows give the shell its relief.
  const relief = g.createLinearGradient(x0, 0, x1, 0);
  relief.addColorStop(0, "rgba(30, 0, 6, 0.35)");
  relief.addColorStop(0.3, "rgba(30, 0, 6, 0)");
  relief.addColorStop(0.7, "rgba(30, 0, 6, 0)");
  relief.addColorStop(1, "rgba(30, 0, 6, 0.45)");
  g.fillStyle = relief;
  g.fill(shell);
  g.globalCompositeOperation = "overlay";
  g.globalAlpha = alpha * 0.35;
  g.fillStyle = g.createPattern(grainTile(), "repeat")!;
  g.fill(shell);
  g.globalCompositeOperation = "source-over";
  g.globalAlpha = alpha;
  carve(g, new Path2D(spiralPoints(eye, hole * 1.15, MASK_REACH * faceR, MASK_TURNS, 140).reduce((d, p, i) => `${d}${i ? "L" : "M"}${p.x},${p.y}`, "")), groove);
  if (vortexCheek) {
    const c = { x: vortexCheek.x * scale, y: vortexCheek.y * scale };
    const mark = 0.06 * faceW;
    const marks = new Path2D();
    for (const dy of [-0.5, 0.5]) {
      marks.moveTo(c.x - mark, c.y + dy * mark);
      marks.lineTo(c.x + mark, c.y + dy * mark - 0.3 * mark);
    }
    carve(g, marks, 0.8 * groove);
  }
  // The eye hole: a raised lip, lit below and shadowed above, around the dark.
  const lip = new Path2D();
  lip.ellipse(eye.x, eye.y, hole, hole * 0.8, 0, 0, Math.PI * 2);
  carve(g, lip, 0.8 * groove);
  g.fillStyle = GROOVE;
  g.fill(lip);
  // Through the hole, the left eye turned to the pinwheel Mangekyō, spinning.
  if (vortexEye) {
    const e = vortexEye;
    drawSharingan({ x: e.x * scale, y: e.y * scale, radius: EYE_IN_HOLE * hole, alpha, contour: ovalContour(eye, 0.95 * hole, 0.76 * hole) }, vortexSpin, 1, g);
  }
  // The gloss: a soft highlight on the forehead and a thin one along the upper rim.
  g.globalCompositeOperation = "screen";
  const gloss = g.createRadialGradient(mid.x - 0.2 * faceW, y0 + 0.28 * faceR, 0, mid.x - 0.2 * faceW, y0 + 0.28 * faceR, 0.45 * faceR);
  gloss.addColorStop(0, "rgba(255, 220, 210, 0.55)");
  gloss.addColorStop(1, "rgba(255, 220, 210, 0)");
  g.fillStyle = gloss;
  g.fill(shell);
  g.globalCompositeOperation = "source-over";
  // The rim: a dark inner edge, half the stroke inside the clip.
  g.strokeStyle = "rgba(20, 0, 4, 0.7)";
  g.lineWidth = 2.5 * groove;
  g.stroke(shell);
  g.restore();
}

// Ragged smoky ribbons and fine hatch lines whirling round the eye.
function drawWind(g: OffscreenCanvasRenderingContext2D, c: Pivot, t: number, level: number, diag: number) {
  const spin = t * WIND_SPIN;
  const at = (r: number, a: number) => ({ x: c.x + r * Math.cos(a), y: c.y + r * Math.sin(a) });
  g.save();
  g.lineCap = "round";
  for (let k = 0; k < WIND_RIBBONS; k++) {
    const phase = (k * 2 * Math.PI) / WIND_RIBBONS + spin * (1 + 0.15 * (k % 2));
    const r0 = (0.04 + 0.03 * (k % 2)) * diag;
    const r1 = (0.3 + 0.06 * (k % 3)) * diag;
    const span = (1.1 + 0.15 * (k % 3)) * Math.PI;
    const thick = (0.022 + 0.01 * ((k * 2) % 3)) * diag;
    const outer: Point[] = [];
    const inner: Point[] = [];
    for (let i = 0; i <= WIND_STEPS; i++) {
      const u = i / WIND_STEPS;
      const a = phase + span * u;
      const r = r0 + (r1 - r0) * u;
      const w = thick * Math.sin(Math.PI * u) ** 0.7;
      // Torn edges: two out-of-step ripples on each side, drifting with time.
      const jagOut = 0.35 * Math.sin(u * 41 + k * 5 + t * 0.012) + 0.2 * Math.sin(u * 97 + k * 13);
      const jagIn = 0.3 * Math.sin(u * 53 + k * 7 - t * 0.01) + 0.2 * Math.sin(u * 83 + k * 3);
      outer.push(at(r + w * (0.5 + 0.5 * jagOut), a));
      inner.push(at(r - w * (0.5 + 0.4 * jagIn), a));
    }
    g.globalAlpha = level;
    // Shaded like smoke lit from outside: dark near the eye, paler toward the rim, a faint light outer edge.
    const shade = g.createRadialGradient(c.x, c.y, r0, c.x, c.y, r1 + thick);
    shade.addColorStop(0, `rgba(${WIND_DEEP}, 0.78)`);
    shade.addColorStop(1, `rgba(${WIND_PALE}, 0.5)`);
    g.fillStyle = shade;
    const ribbon = new Path2D();
    outer.forEach((p, i) => (i ? ribbon.lineTo(p.x, p.y) : ribbon.moveTo(p.x, p.y)));
    for (let i = inner.length - 1; i >= 0; i--) ribbon.lineTo(inner[i].x, inner[i].y);
    ribbon.closePath();
    g.fill(ribbon);
    const rim = new Path2D();
    outer.forEach((p, i) => (i ? rim.lineTo(p.x, p.y) : rim.moveTo(p.x, p.y)));
    g.strokeStyle = `rgba(${WIND_RIM}, 0.18)`;
    g.lineWidth = Math.max(1, 0.0015 * diag);
    g.stroke(rim);
    // Fibres trailing past the ribbon's tail, like streaks of blown dust.
    g.strokeStyle = `rgba(${WIND_FIBRE}, 0.55)`;
    for (const f of [-0.5, 0.6]) {
      g.lineWidth = Math.max(1, 0.0015 * diag);
      g.beginPath();
      for (let i = 0; i <= WIND_STEPS; i++) {
        const u = 0.15 + (i / WIND_STEPS) * (1.0 + 0.1 * f);
        const r = r0 + (r1 - r0) * u + f * thick * 0.5;
        const p = at(r, phase + span * u);
        if (i) g.lineTo(p.x, p.y);
        else g.moveTo(p.x, p.y);
      }
      g.stroke();
    }
  }
  // Fine hatch ticks on a ring, drawn over a little more than half of it.
  g.strokeStyle = `rgba(${WIND_FIBRE}, 0.35)`;
  g.lineWidth = Math.max(1, 0.001 * diag);
  const ring = 0.36 * diag;
  g.beginPath();
  for (let i = 0; i < HATCH_TICKS; i++) {
    const a = -spin * 0.6 + (i / HATCH_TICKS) * 1.2 * Math.PI;
    const len = (0.02 + 0.015 * Math.abs(Math.sin(i * 2.3))) * diag;
    const p = at(ring, a);
    const q = at(ring + len, a + 0.04);
    g.moveTo(p.x, p.y);
    g.lineTo(q.x, q.y);
  }
  g.stroke();
  g.restore();
}

// The person is masked, then twisted into a vortex about the left eye and sucked into a dark dot as ink lines
// and pale blades whirl and the room swirls; the empty room holds until the recast runs it back.
function drawVortex(frame: VideoFrame, t: number, step: VortexStep) {
  if (step.mask <= 0 && step.plate <= 0) return;
  const withPerson = step.plate > 0 && step.ribbons < 1;
  // The cut-out feeds the warp; while the face shows it only places a pivot (when no face is found) and samples
  // the room's light for the plate, which needs no more than one mask per colour rebuild.
  const sample = step.face && (!vortexPivot || t - vortexSampleMs >= GAIN_REBUILD_MS);
  if (segmenter && (withPerson || sample)) {
    try {
      segmentMask(frame, t, (confidence, mask) => {
        sizeTo(cutMask, mask.width, mask.height);
        cutPixels = cutoutAlpha(confidence, cutPixels);
        cutMaskCtx.putImageData(new ImageData(cutPixels, mask.width, mask.height), 0, 0);
        personAt = personBox(confidence, mask.width, mask.height);
        if (hasPlate()) readGain(confidence, mask, GAIN_REBUILD_MS);
        vortexMasked = true;
        vortexSampleMs = t;
      });
    } catch (err) {
      logError(`segmenter failed, vortex off: ${err}`);
      dispose(segmenter);
      segmenter = null;
    }
  }
  const landmarks = step.face ? faceLandmarks(frame, t) : null;
  const start = performance.now();
  const { width, height } = canvas;
  if (landmarks) readVortexFace(landmarks);
  vortexSpin = t * EYE_SPIN;
  if (!vortexPivot && personAt) {
    const s = width / cutMask.width;
    vortexPivot = { x: ((personAt.x0 + personAt.x1) / 2) * s, y: personAt.y0 * s, radius: PIVOT_FALLBACK * height };
  }
  // Neither a face nor a person seen in the charge: turn about where a head usually is.
  const pivot = vortexPivot ?? { x: width / 2, y: PIVOT_HEAD * height, radius: PIVOT_FALLBACK * height };
  // The mask sits on the live face while the live frame shows; under the room it rides the twisted person.
  if (step.plate < 1) drawSpiralMask(ctx, 1, step.mask);
  if (step.plate > 0) {
    ctx.save();
    ctx.globalAlpha = step.plate;
    ctx.fillStyle = "#000";
    if (hasPlate()) ctx.drawImage(matchedPlate(), 0, 0, width, height);
    else ctx.fillRect(0, 0, width, height);
    ctx.restore();
  }
  // GL: the warp, then the ink, wind and eye on their own layer over it. 2D: the plate alone, the overlay on ctx.
  // A frame the segmenter returned no mask for reuses the last one, so the person does not flicker out.
  const person = compositor !== null && step.plate > 0 && withPerson && vortexMasked;
  const warp = compositor !== null && step.plate > 0 && step.swirl > 0;
  const overlay = step.lines > 0 || step.blades > 0 || step.dot > 0;
  let g = ctx;
  if (compositor && overlay) {
    sizeTo(vortexOver, width, height);
    vortexOverCtx.clearRect(0, 0, width, height);
    g = vortexOverCtx;
  }
  const diag = Math.hypot(width, height);
  const dotR = INK_FROM * pivot.radius;
  g.save();
  if (step.lines > 0) {
    g.globalAlpha = step.lines;
    g.strokeStyle = "rgba(20, 20, 24, 0.5)";
    g.lineCap = "round";
    g.lineWidth = Math.max(1, 0.0025 * height);
    for (let k = 0; k < INK_ARMS; k++) {
      g.beginPath();
      spiralPoints(pivot, dotR, INK_REACH * diag, INK_TURNS, 60, (k * 2 * Math.PI) / INK_ARMS + t * INK_SPIN).forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)));
      g.stroke();
    }
  }
  if (step.blades > 0) drawWind(g, pivot, t, step.blades, diag);
  const eyeR = EYE_IN_HOLE * MASK_HOLE * pivot.radius;
  if (step.dot > 0) {
    // The eye stays at the heart of the vortex, over the twisted person, until they are gone.
    drawSharingan({ x: pivot.x, y: pivot.y, radius: eyeR, alpha: step.dot, contour: ovalContour(pivot, 0.95 * MASK_HOLE * pivot.radius, 0.76 * MASK_HOLE * pivot.radius) }, vortexSpin, 1, g);
    glowDisc(pivot.x, pivot.y, 0.5 * eyeR, "255, 200, 190", 0.6 * step.dot);
  }
  g.restore();
  if (compositor && (person || warp || overlay)) {
    if (person) {
      sizeTo(vortexPerson, width, height);
      vortexPersonCtx.globalCompositeOperation = "copy";
      vortexPersonCtx.drawImage(frame, 0, 0, width, height);
      vortexPersonCtx.globalCompositeOperation = "destination-in";
      vortexPersonCtx.imageSmoothingEnabled = true;
      vortexPersonCtx.drawImage(cutMask, 0, 0, width, height);
      vortexPersonCtx.globalCompositeOperation = "source-over";
      drawSpiralMask(vortexPersonCtx, 1, step.mask);
    }
    const room = warp ? (hasPlate() ? matchedPlate() : vortexBlack) : null;
    vortexT0 ??= t;
    compositor.vortex({
      room,
      roomKey: matchedAtMs,
      person: person ? vortexPerson : null,
      over: overlay ? vortexOver : null,
      params: vortexParams(step, t, width, height),
      pivot,
      dotRadius: eyeR,
      plate: step.plate,
      tMs: t - vortexT0,
    });
    vortexFrame = true;
  }
  if (person || warp) vortexMs.push(performance.now() - start);
}

function resetDustCube() {
  cubeHands.reset();
  cubeSmooth.reset();
  cubeAnchor = null;
  cubeTimes = null;
  cubeMotes = [];
  cubeDustStartMs = null;
  cubeVoidDust = -1;
  cubeShards = null;
  cubeShatterMs = null;
  // The full-size overlay is a few MB: give it back between casts.
  sizeTo(cubeOverlay, 1, 1);
}

// A glass cube grows between the clasped hands with arcs and sparkles around it, is thrown at the screen and
// lands around the person, its middle booms white, and everything inside crumbles into motes over a dark void.
// With the compositor (and no debug overlay) the void, room, glass and flash are one GL pass, the edges go
// to the bolt layer and everything else is drawn on the overlay; the 2D canvas gets none of it.
function drawDustCube(t: number, step: DustCubeStep, hands: NormalizedLandmark[][], gesture: boolean) {
  if (step.cube <= 0 && step.void <= 0 && step.room <= 0 && step.shatter <= 0 && step.flash <= 0) return;
  const start = performance.now();
  const { width, height } = canvas;
  if (step.hands) {
    const anchor = cubeSmooth.update(cubeHands.update(hands, width, height, t, gesture), t);
    if (anchor) cubeAnchor = anchor;
  }
  // The spin runs until the cube lands, then holds, so the dust outline matches the cube.
  if (step.throw < 1) cubeSpin = 0.6 + t / 900;
  const gpu = glReveal();
  if (gpu) {
    sizeTo(cubeOverlay, width, height);
    cubeOverCtx.clearRect(0, 0, width, height);
    cubeOverUsed = false;
    cubeGlass = null;
    boltCount = 0;
  }
  const clasp = cubeAnchor ?? launchPoint(null, width, height);
  const inHands = { ...clasp, r: clasp.r * CUBE_IN_HANDS };
  const target = cubeTarget(clasp, width, height);
  // Without a fitting room the void stays, so the person never shows through before the shatter.
  const voidLevel = hasPlate() ? step.void : Math.max(step.void, step.room);
  const room = hasPlate() ? step.room : 0;
  const landed = step.boom > 0 && voidLevel > 0;
  if (landed) drawCubeDust(t, { ...step, void: voidLevel }, target, room, gpu);
  // Gone: the empty room, over the void as it fades, until the recast.
  if (!gpu && room > 0) {
    ctx.save();
    ctx.globalAlpha = room;
    ctx.drawImage(matchedPlate(), 0, 0, width, height);
    ctx.restore();
  }
  // The recast: the cube reforms where it landed, over the room.
  if (step.room > 0 && step.cube > 0) {
    drawGlassCube(target, step.cube, 0.5 * step.cube, gpu);
  } else if (step.cube > 0) {
    const thrown = step.throw > 0 || !step.hands;
    const at = thrown ? throwAnchor(inHands, target, step.throw) : { ...inHands, r: inHands.r * step.cube };
    drawGlassCube(at, thrown ? step.cube : 1, thrown ? 1 - step.boom : step.cube, gpu);
    if (step.hands) drawOrbit(inHands, step.cube, t);
  }
  if (step.boom > 0 && step.dust < 1) drawBoom(target, step.boom, 1 - step.dust);
  // The shatter's flash, not the throw's: only the recast flashes with the boom already done.
  if (step.shatter > 0 || (step.flash > 0 && step.boom === 1)) cubeShatterMs ??= t;
  if (cubeShatterMs !== null && t - cubeShatterMs < SHATTER_MS) drawShards(target, t - cubeShatterMs);
  if (gpu && compositor) {
    if (boltCount) compositor.bolt(boltBuf, boltCount);
    compositor.dust({
      mask: landed && cubeVoidBytes ? cubeVoidBytes : null,
      maskWidth: cubeVoidSize.width,
      maskHeight: cubeVoidSize.height,
      maskKey: cubeVoidSize.key,
      plate: room > 0 ? matchedPlate() : null,
      plateKey: matchedAtMs,
      over: cubeOverUsed ? cubeOverlay : null,
      dust: step.dust,
      void: voidLevel,
      room,
      flash: step.flash,
      glass: cubeGlass,
    });
    dustQueued = true;
  } else if (step.flash > 0) {
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.fillStyle = `rgba(255, 255, 255, ${0.7 * step.flash})`;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  }
  // Frames holding the void or the room alone are cheap: counting them would keep the lite mode off.
  if (dustBusy(step, cubeDustStartMs === null ? null : t - cubeDustStartMs)) dustMs.push(performance.now() - start);
}

const dustGridRows = () => Math.max(1, Math.round((DUST_GRID * canvas.height) / canvas.width));

// The layer the cube's overlay parts go on: the GL overlay with the compositor, else the frame.
function cubeLayer(): OffscreenCanvasRenderingContext2D {
  if (!glReveal()) return ctx;
  cubeOverUsed = true;
  return cubeOverCtx;
}

// Inside the landed cube's outline the frame turns into a dark void from the middle outward, shedding motes
// coloured by what they broke off from. On GL only the times and motes are built here; the pass draws the void.
function drawCubeDust(t: number, step: DustCubeStep, target: Anchor, room: number, gpu: boolean) {
  const { width, height } = canvas;
  const gw = DUST_GRID;
  const gh = dustGridRows();
  if (!cubeTimes) {
    const k = gw / width;
    const hull = convexHull(cubeVertices(target, cubeSpin).map((p) => ({ x: p.x * k, y: p.y * k })));
    cubePath = pathMask(hull, gw, gh, cubePath);
    cubeTimes = dustTimes(cubePath, gw, gh, { x: target.x * k, y: target.y * k }, DUST_NOISE);
    cubeMotes = spawnMotes(cubeTimes, gw, gh, dustLite ? MOTES_LITE : MOTES, mulberry32(Math.floor(t)));
    sizeTo(cubeGrid, gw, gh);
    cubeGridCtx.drawImage(canvas, 0, 0, gw, gh);
    const pixels = cubeGridCtx.getImageData(0, 0, gw, gh).data;
    cubeMoteColors = cubeMotes.map((m) => `rgb(${moteColor(pixels, gw, gh, m).map((c) => Math.round(c * 255)).join(", ")})`);
    cubeVoidBytes = voidBytes(cubeTimes, cubeVoidBytes);
    cubeVoidSize = { width: gw, height: gh, key: cubeVoidSize.key + 1 };
  }
  if (step.dust > 0) cubeDustStartMs ??= t;
  if (!gpu) {
    // Past the crumble the void layer stops changing: rebuild it only while the dust moves.
    if (step.dust !== cubeVoidDust) {
      cubeVoidDust = step.dust;
      const dust = (cubeAlpha = dustAlpha(cubeTimes, step.dust, cubeAlpha));
      cubeVoidPixels = cubeVoidPixels && cubeVoidPixels.length === dust.length * 4 ? cubeVoidPixels : new Uint8ClampedArray(dust.length * 4);
      for (let i = 0; i < dust.length; i++) {
        cubeVoidPixels[i * 4] = VOID_RGB[0];
        cubeVoidPixels[i * 4 + 1] = VOID_RGB[1];
        cubeVoidPixels[i * 4 + 2] = VOID_RGB[2];
        cubeVoidPixels[i * 4 + 3] = dust[i];
      }
      sizeTo(cubeVoid, gw, gh);
      cubeVoidCtx.putImageData(new ImageData(cubeVoidPixels, gw, gh), 0, 0);
    }
    ctx.save();
    ctx.globalAlpha = step.void;
    ctx.drawImage(cubeVoid, 0, 0, width, height);
    ctx.restore();
  }
  // The room covers the motes as it fades in: on 2D the plate drawn after them does it, on GL they sit over it.
  const clock = cubeDustStartMs === null ? null : t - cubeDustStartMs;
  if (clock !== null && clock < DUST_MS + MOTE_MS) drawMotes(clock, gpu ? step.void * (1 - room) : step.void, gpu);
}

// Each mote its own size and colour: a streak from where it was 40 ms ago on GL, a square on 2D.
function drawMotes(clockMs: number, level: number, gpu: boolean) {
  const { width, height } = canvas;
  const base = Math.max(2, width / 400);
  const g = cubeLayer();
  g.save();
  g.lineCap = "round";
  cubeMotes.forEach((mote, i) => {
    const age = clockMs - mote.at * DUST_MS;
    const f = moteFrame(mote, age);
    if (!f) return;
    const size = base * mote.size;
    g.globalAlpha = f.alpha * level;
    if (gpu) {
      const from = moteFrame(mote, Math.max(0, age - MOTE_STREAK_MS))!;
      g.strokeStyle = cubeMoteColors[i];
      g.lineWidth = size;
      g.beginPath();
      g.moveTo(from.x * width, from.y * height);
      g.lineTo(f.x * width, f.y * height);
      g.stroke();
    } else {
      g.fillStyle = cubeMoteColors[i];
      g.fillRect(f.x * width - size / 2, f.y * height - size / 2, size, size);
    }
  });
  g.restore();
}

// The glass. GL: the pass refracts, tints and lights it inside its outline, its edges go to the bolt layer
// (white core, pink halo). 2D: faint pale faces and thin pink-white edges. Both: a white core.
function drawGlassCube(at: Anchor, alpha: number, core: number, gpu: boolean) {
  const v = cubeVertices(at, cubeSpin);
  const width = Math.max(1.5, Math.min(4, at.r * 0.03));
  const edges = new Path2D();
  for (const [a, b] of CUBE_EDGES) {
    edges.moveTo(v[a].x, v[a].y);
    edges.lineTo(v[b].x, v[b].y);
  }
  if (gpu) {
    cubeGlass = { x: at.x, y: at.y, r: at.r, alpha, hull: convexHull(v) };
    for (const [a, b] of CUBE_EDGES) queueBolt(v[a].x, v[a].y, v[b].x, v[b].y, width, 0.95 * alpha, 3, NO_CUTS, 2);
  } else {
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.globalAlpha = alpha;
    CUBE_FACES.forEach((face, i) => {
      ctx.fillStyle = `rgba(${GLASS_FACE}, ${i === 0 ? 0.12 : 0.06})`;
      ctx.beginPath();
      face.forEach((k, j) => (j ? ctx.lineTo(v[k].x, v[k].y) : ctx.moveTo(v[k].x, v[k].y)));
      ctx.closePath();
      ctx.fill();
    });
    ctx.strokeStyle = `rgba(${GLASS_EDGE}, 0.95)`;
    ctx.lineWidth = width;
    ctx.stroke(edges);
    ctx.restore();
  }
  const gl = glow();
  if (gl) {
    gl.globalAlpha = alpha;
    gl.lineWidth = width;
    gl.strokeStyle = `rgba(${GLASS_EDGE}, 0.95)`;
    gl.stroke(edges);
  }
  if (core > 0) {
    const g = cubeLayer();
    const r = Math.max(1, at.r * 0.75 * core);
    const disc = g.createRadialGradient(at.x, at.y, 0, at.x, at.y, r);
    disc.addColorStop(0, "rgba(255, 255, 255, 1)");
    disc.addColorStop(0.4, "rgba(255, 255, 255, 0.85)");
    disc.addColorStop(1, `rgba(${GLASS_FACE}, 0)`);
    g.save();
    g.globalCompositeOperation = "lighter";
    g.globalAlpha = alpha;
    g.fillStyle = disc;
    g.fillRect(at.x - r, at.y - r, r * 2, r * 2);
    g.restore();
    glowDisc(at.x, at.y, r * 0.5, "255, 255, 255", alpha);
  }
}

// Two thin glowing arcs orbiting the charging cube on tilted ellipses, and sparkles drifting around it.
function drawOrbit(at: Anchor, level: number, t: number) {
  const r = at.r * Math.max(0.3, level);
  const g = cubeLayer();
  g.save();
  g.globalCompositeOperation = "lighter";
  g.globalAlpha = level;
  g.strokeStyle = `rgba(${GLASS_EDGE}, 0.85)`;
  g.lineWidth = Math.max(1, r * 0.05);
  g.lineCap = "round";
  if (!dustLite) {
    g.shadowColor = GLASS_GLOW;
    g.shadowBlur = Math.min(GLOW_MAX, r * 0.25);
  }
  for (const [speed, tilt, phase] of [[1 / 500, 0.5, 0], [-1 / 650, -0.7, 2]]) {
    const a = t * speed + phase;
    g.beginPath();
    g.ellipse(at.x, at.y, r * 1.8, r * 0.55, tilt, a, a + Math.PI * 1.1);
    g.stroke();
  }
  g.shadowBlur = 0;
  g.fillStyle = "rgb(255, 235, 245)";
  const size = Math.max(1.5, r * 0.07);
  const count = dustLite ? SPARKLES_LITE : SPARKLES;
  for (let i = 0; i < count; i++) {
    const f = sparkleFrame(i, t);
    g.globalAlpha = level * f.alpha;
    g.fillRect(at.x + Math.cos(f.angle) * f.radius * r - size / 2, at.y + Math.sin(f.angle) * f.radius * r * 0.7 - size / 2, size, size);
  }
  g.restore();
}

// The reformed cube breaking: glass pieces flying out from its middle, spinning and fading.
function drawShards(target: Anchor, ageMs: number) {
  cubeShards ??= shatterShards(convexHull(cubeVertices(target, cubeSpin)), target, SHARDS_PER_EDGE, mulberry32(Math.floor(target.x * 31 + target.y)));
  const g = cubeLayer();
  g.save();
  g.globalCompositeOperation = "lighter";
  g.fillStyle = `rgba(${GLASS_FACE}, 0.2)`;
  g.strokeStyle = `rgba(${GLASS_EDGE}, 0.95)`;
  g.lineWidth = 2;
  for (const shard of cubeShards) {
    const f = shardFrame(shard, ageMs);
    if (!f) continue;
    g.globalAlpha = f.alpha;
    g.setTransform(Math.cos(f.angle), Math.sin(f.angle), -Math.sin(f.angle), Math.cos(f.angle), f.x, f.y);
    g.beginPath();
    shard.points.forEach((p, j) => (j ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)));
    g.closePath();
    g.fill();
    g.stroke();
  }
  g.restore();
}

// One soft white puff, drawn once and scaled into the boom's cloud.
function puffSprite(): OffscreenCanvas {
  if (cubePuff) return cubePuff;
  cubePuff = new OffscreenCanvas(PUFF_SIZE, PUFF_SIZE);
  const g = cubePuff.getContext("2d")!;
  const h = PUFF_SIZE / 2;
  const puff = g.createRadialGradient(h, h, 0, h, h, h);
  puff.addColorStop(0, "rgba(255, 255, 255, 0.95)");
  puff.addColorStop(0.6, "rgba(255, 250, 252, 0.7)");
  puff.addColorStop(1, "rgba(255, 245, 250, 0)");
  g.fillStyle = puff;
  g.fillRect(0, 0, PUFF_SIZE, PUFF_SIZE);
  return cubePuff;
}

// The cube's middle booms: a white cloud filling it, fading as the dust takes over.
function drawBoom(at: Anchor, grow: number, level: number) {
  const ball = at.r * (0.3 + 0.9 * grow);
  const sprite = puffSprite();
  const g = cubeLayer();
  g.save();
  g.globalAlpha = level;
  for (const [dx, dy, k] of dustLite ? BOOM_PUFFS.slice(0, 3) : BOOM_PUFFS) {
    const r = ball * k;
    g.drawImage(sprite, at.x + dx * ball - r, at.y + dy * ball - r, r * 2, r * 2);
  }
  g.restore();
}

function drawClones(frame: VideoFrame, t: number, step: CloneStep) {
  if (!step.segmenter || !segmenter) return;
  const start = performance.now();
  // GL when the matte runs: the clones are cut through it on the GPU. Otherwise the 2D cut-outs.
  // The overlay is on for the whole cast; only the debug overlay keeps the clones in 2D.
  const gl = compositor?.matteReady && !settings.debugOverlay ? compositor : null;
  // The two paths keep separate rings, and the GL ring is remade at a new frame size: a switch (context
  // loss, matte off) or a resize starts the delays over, so no clone reads a slot that is now empty.
  const path = `${gl ? "gl" : "2d"} ${canvas.width}x${canvas.height}`;
  if (clonesPath !== path) ringStamps = new Array(RING_SIZE).fill(NaN);
  clonesPath = path;
  clonesStartMs ??= t;
  let cut = false;
  try {
    cut = gl ? cutOutGl(frame, t, step, gl) : cutOut(frame, t);
  } catch (err) {
    logError(`segmenter failed, clones off: ${err}`);
    dispose(segmenter);
    segmenter = null;
  }
  if (!cut) return;
  if (!gl) drawClones2d(t, step);
  cloneMs.push(performance.now() - start);
}

function steadyCloneBox(confidence: Float32Array, w: number, h: number) {
  cloneBox = steadyBox(confidence, w, h, castBoxWidth);
  if (!cloneBox) return;
  castBoxWidth ??= cloneBox.x1 - cloneBox.x0;
  castBoxTop ??= cloneBox.y0;
}

// The clones' layout eases toward the person's current one; held while nobody is seen.
function followPerson(t: number) {
  const { width, height } = canvas;
  if (cloneBox) layout = followLayout(layout, cloneLayout(cloneBox, width, height), layoutMs === null ? 0 : t - layoutMs);
  layoutMs = t;
}

// The clone's draw transform about its foot, swelling by the pop.
function cloneMatrix(c: CloneTransform, pop: number) {
  const scale = c.scale * pop;
  return { scale, shiftX: c.anchorX + c.dx - c.anchorX * scale, shiftY: c.anchorY + c.dy - c.anchorY * scale };
}

// GL: the mask, the box and the camera for this frame's ring slot; the clones far first from their delayed
// slots, the aura, and the charm clouds and hearts.
function cutOutGl(frame: VideoFrame, t: number, step: CloneStep, gl: Compositor): boolean {
  let raw: Float32Array | null = null;
  let mw = 0;
  let mh = 0;
  segmentMask(frame, t, (confidence, mask, rawMask) => {
    cutPixels = cutoutAlpha(confidence, cutPixels);
    sizeTo(cutMask, mask.width, mask.height);
    cutMaskCtx.putImageData(new ImageData(cutPixels, mask.width, mask.height), 0, 0);
    personAt = personBox(confidence, mask.width, mask.height);
    steadyCloneBox(confidence, mask.width, mask.height);
    raw = rawMask;
    mw = mask.width;
    mh = mask.height;
  });
  // The guide must match the mask pixel for pixel.
  if (!raw || segInput.width !== mw || segInput.height !== mh) return false;
  const { width, height } = canvas;
  sizeTo(cloneCam, width, height);
  cloneCamCtx.drawImage(frame, 0, 0, width, height);
  const slot = ringNext;
  ringStamps[slot] = t;
  ringNext = (ringNext + 1) % RING_SIZE;
  followPerson(t);
  const draws = [];
  if (step.alpha > 0 && layout) {
    // Furthest delay first: the clone further back is drawn under the nearer one.
    for (const i of [...layout.keys()].reverse()) {
      const from = pickDelayed(ringStamps, t, CLONE_DELAYS_MS[i]);
      if (from === null) continue;
      const c = layout[i];
      const m = cloneMatrix(c, step.pop);
      const rect = cloneBox ? cloneRect(cloneBox, c, width, height) : { cx: c.anchorX + c.dx, cy: height / 2, w: width / 4, h: height };
      draws.push({ slot: from, ...m, tone: CLONE_TONE[i], rect, shadow: cloneShadow(c.dx, width, height) });
    }
  }
  const charm = settings.jutsus.shadowClones.charm;
  const box = cloneBox ?? personAt;
  const rects = charm && box && layout && step.alpha > 0 ? layout.map((c) => cloneRect(charmBox(box, castBoxTop), c, width, height)) : [];
  const shown = charm && step.alpha > 0 ? charmHearts(rects, t) : [];
  // A bursting heart flashes; not one behind the person, the bloom is added over them.
  for (const h of shown) if (h.burst > 0 && !h.back) glowDisc(h.x, h.y, h.size, "255, 150, 195", 0.5 * (1 - h.burst) * step.alpha);
  const chakra = step.chakra > 0 && settings.jutsus.shadowClones.chakra;
  if (chakra) drawChakra(step.chakra, t, false);
  const rgb: [number, number, number] = charm ? [CHARM_PINK.r / 255, CHARM_PINK.g / 255, CHARM_PINK.b / 255] : [70 / 255, 170 / 255, 1];
  gl.clones({
    camera: cloneCam,
    raw,
    maskWidth: mw,
    maskHeight: mh,
    guide: segInput,
    slot,
    slots: RING_SIZE,
    clones: draws,
    reveal: step.alpha,
    // A slow flicker, so the aura reads as energy rather than a halo.
    aura: chakra ? { bytes: new Uint8Array(cutPixels!.buffer), level: step.chakra * (0.75 + 0.25 * Math.sin(t / 60)), rgb } : null,
    charm: charm ? { rects, hearts: shown } : null,
    t: t - clonesStartMs!,
  });
  clonesQueued = true;
  return true;
}

// 2D: the cut-outs from the ring, the aura and the charm drawn on the canvas.
function drawClones2d(t: number, step: CloneStep) {
  const { width, height } = canvas;
  followPerson(t);
  if (step.chakra > 0 && settings.jutsus.shadowClones.chakra) drawChakra(step.chakra, t, true);
  if (step.alpha > 0 && layout) {
    sizeTo(cloneCanvas, width, height);
    cloneCtx.clearRect(0, 0, width, height);
    // Furthest delay first: the clone further back is drawn under the nearer one.
    [...layout.keys()].reverse().forEach((i) => {
      const slot = pickDelayed(ringStamps, t, CLONE_DELAYS_MS[i]);
      if (slot === null) return;
      const m = cloneMatrix(layout![i], step.pop);
      cloneCtx.setTransform(m.scale, 0, 0, m.scale, m.shiftX, m.shiftY);
      cloneCtx.drawImage(ring[slot], 0, 0);
    });
    cloneCtx.setTransform(1, 0, 0, 1, 0, 0);
    const charm = settings.jutsus.shadowClones.charm;
    // Clouds and hearts follow the person; with nobody seen, the clones keep their tint and lose those.
    const box = cloneBox ?? personAt;
    const rects = charm && box ? layout.map((c) => cloneRect(charmBox(box, castBoxTop), c, width, height)) : [];
    if (charm) {
      // Pink over the clones only (source-atop keeps it inside them), then clouds across them; the live
      // person is drawn after, so neither touches them.
      cloneCtx.globalCompositeOperation = "source-atop";
      cloneCtx.fillStyle = pink(CHARM_TINT);
      cloneCtx.fillRect(0, 0, width, height);
      cloneCtx.globalCompositeOperation = "source-over";
      for (const r of rects) drawClouds(cloneCtx, r, t);
    }
    cloneCtx.drawImage(liveCutout(), 0, 0);
    ctx.save();
    ctx.globalAlpha = step.alpha;
    ctx.drawImage(cloneCanvas, 0, 0);
    ctx.restore();
    if (charm) drawHearts(ctx, rects, t, step.alpha);
  }
}

// Each band is a row of overlapping soft white puffs, a little uneven so it reads as cloud.
function drawClouds(g: OffscreenCanvasRenderingContext2D, rect: Rect, t: number) {
  if (!cloudPuff) {
    cloudPuff = new OffscreenCanvas(64, 64);
    const g = cloudPuff.getContext("2d")!;
    const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, "rgba(255, 255, 255, 1)");
    grad.addColorStop(0.7, "rgba(255, 250, 253, 0.95)");
    grad.addColorStop(1, "rgba(255, 240, 248, 0)");
    g.fillStyle = grad;
    g.fillRect(0, 0, 64, 64);
  }
  cloudBands(rect, t).forEach((band, b) => {
    const step = band.puffR * 1.1;
    const n = Math.ceil(band.width / step);
    for (let i = 0; i <= n; i++) {
      const r = band.puffR * (0.8 + 0.4 * flameRand(i, 11 + b));
      const x = band.x - band.width / 2 + i * step;
      const y = band.y + (flameRand(i, 21 + b) - 0.5) * band.puffR * 0.8;
      g.drawImage(cloudPuff!, x - r * 1.3, y - r * 1.3, r * 2.6, r * 2.6);
    }
  });
}

// This frame's hearts. New ones every 250 ms on a random clone; each pops, rises and bursts.
function charmHearts(rects: Rect[], t: number): HeartDraw[] {
  if (rects.length && t - lastHeartMs >= HEART_EVERY_MS) {
    // Keeps the 250 ms rhythm whatever the frame rate; restarts from now after a gap.
    lastHeartMs = t - lastHeartMs > 2 * HEART_EVERY_MS ? t : lastHeartMs + HEART_EVERY_MS;
    hearts.push(spawnHeart(rects[Math.floor(Math.random() * rects.length)], t, Math.random));
  }
  const frames: HeartDraw[] = [];
  hearts = hearts.filter((h) => {
    const f = heartFrame(h, t);
    if (f) frames.push({ ...f, back: h.back, phase: h.phase });
    return f !== null;
  });
  return frames;
}

// 2D: flat hearts, fading where the shader's burst.
function drawHearts(g: OffscreenCanvasRenderingContext2D, rects: Rect[], t: number, alpha: number) {
  g.save();
  for (const f of charmHearts(rects, t)) {
    g.globalAlpha = alpha * f.alpha;
    g.fillStyle = pink(1);
    heartPath(g, f.x, f.y, f.size);
    g.fill();
    g.fillStyle = "rgba(255, 255, 255, 0.6)";
    g.beginPath();
    g.arc(f.x - f.size * 0.22, f.y - f.size * 0.12, f.size * 0.09, 0, Math.PI * 2);
    g.fill();
  }
  g.restore();
}

// A heart `size` wide, centred on (x, y).
function heartPath(g: OffscreenCanvasRenderingContext2D, x: number, y: number, size: number) {
  const s = size / 2;
  g.beginPath();
  g.moveTo(x, y + s * 0.9);
  g.bezierCurveTo(x - s * 1.2, y + s * 0.1, x - s * 0.9, y - s * 0.9, x, y - s * 0.35);
  g.bezierCurveTo(x + s * 0.9, y - s * 0.9, x + s * 1.2, y + s * 0.1, x, y + s * 0.9);
  g.closePath();
}

// A puff of smoke on each clone, spawned as the puff starts.
function drawPuffs(step: CloneStep) {
  if (step.puffMs === null) {
    puffs = null;
    return;
  }
  if (!puffs && layout && (cloneBox ?? personAt)) {
    const { width, height } = canvas;
    const box = (cloneBox ?? personAt)!;
    puffs = layout.map((c) => {
      // The layout is frozen but the clones follow the person: place the puff from where they are now.
      const r = cloneRect(box, c, width, height);
      return spawnPuff(r.cx, r.cy, r.w * 0.6, Math.random);
    });
  }
  if (puffs) renderPuffs(puffs, step.puffMs);
}

function renderPuffs(groups: PuffParticle[][], puffMs: number) {
  if (!compositor) return;
  let count = 0;
  for (const puff of groups) count = queuePuff(puff, puffMs, count);
  compositor.sprites(crowData, count);
}

// Queues a puff's live particles as sprites after the first count; returns the new count.
function queuePuff(puff: PuffParticle[], puffMs: number, count: number) {
  for (const p of puff) {
    const f = puffFrame(p, puffMs);
    if (!f) continue;
    crowData.set([f.x, f.y, f.size, f.heading, f.alpha, f.frame, f.roll], count++ * CROW_FLOATS);
  }
  return count;
}

const SUB_GAIN_MS = 100;
const SUB_PUFF_AT = [0.25, 0.5, 0.75];

// The person box (and the camera gain) is read during the charge; from the swap the matched plate covers the
// frame, its light is read around the log, and the log drops in where the person stood, under the smoke,
// squashes and kicks dust as it lands. On the return it hops up into the smoke and fades.
function drawSubstitution(frame: VideoFrame, t: number, state: VanishState, step: SubstitutionStep) {
  if (step.segmenter && segmenter) {
    try {
      segmentMask(frame, t, (confidence, mask) => {
        subBox = personBox(confidence, mask.width, mask.height) ?? subBox;
        if (hasPlate()) readGain(confidence, mask, SUB_GAIN_MS);
      });
    } catch (err) {
      logError(`segmenter failed, substitution box off: ${err}`);
      dispose(segmenter);
      segmenter = null;
    }
  }
  const { width, height } = canvas;
  const rect = logLayout(subBox, width, height);
  const since = t - stateSinceMs;
  const plate = hasPlate();
  if (step.hidden && !subHidden) matchedAtMs = -Infinity;
  subHidden = step.hidden;
  if (!step.hidden) subNoPlateLogged = false;
  else if (!plate && !subNoPlateLogged) {
    log("substitution: no room photo fits, live frame");
    subNoPlateLogged = true;
  }
  if (step.hidden && plate) {
    const room = matchedPlate();
    ctx.drawImage(room, 0, 0, width, height);
    subLight ??= readLogLight(room, rect, width, height);
  }
  let pose: { dy: number; angle: number; sx: number; sy: number; alpha: number } | null = null;
  if (plate && state === "REAPPEAR") {
    const lift = logLift(since);
    if (lift) pose = { ...lift, sx: 1, sy: 1 };
  } else if (step.hidden && plate) {
    const drop = state === "VANISH" ? logDrop(since) : { dy: 0, angle: 0 };
    const squash = state === "VANISH" ? logSquash(since) : { sx: 1, sy: 1 };
    if (drop) pose = { ...drop, ...squash, alpha: 1 };
  }
  if (pose) drawLogAt(rect, pose);
  if (state === "VANISH" && plate && since >= LAND_MS) subDust ??= landingDust(rect, Math.random);
  if (state !== "VANISH" || !plate) subDust = null;
  if (step.puffMs === null) subPuffs = null;
  else if (!subPuffs) {
    const box = subBox ?? { x0: rect.x / width, y0: rect.y / height, x1: (rect.x + rect.w) / width, y1: (rect.y + rect.h) / height };
    const cx = ((box.x0 + box.x1) / 2) * width;
    const radius = (box.x1 - box.x0) * width * 0.6;
    subPuffs = SUB_PUFF_AT.map((f) => spawnPuff(cx, (box.y0 + f * (box.y1 - box.y0)) * height, radius, Math.random));
  }
  if (!compositor) return;
  let count = 0;
  if (subPuffs && step.puffMs !== null) for (const puff of subPuffs) count = queuePuff(puff, step.puffMs, count);
  if (subDust) count = queuePuff(subDust, since - LAND_MS, count);
  if (count) compositor.sprites(crowData, count);
}

// The room's light around the log, from the plate shrunk to the light grid.
function readLogLight(room: OffscreenCanvas, rect: LogRect, width: number, height: number): LogLight {
  subGridCtx.drawImage(room, 0, 0, subGrid.width, subGrid.height);
  const pixels = subGridCtx.getImageData(0, 0, subGrid.width, subGrid.height).data;
  return logLight(pixels, subGrid.width, subGrid.height, { x: rect.x / width, y: rect.y / height, w: rect.w / width, h: rect.h / height });
}

function resetFireball() {
  mouthSmooth.reset();
  fireOrigin = null;
  fireAim = null;
  fireMode = null;
  embers = [];
  lastEmberMs = -Infinity;
  firePuffs = null;
  fireT0 = null;
}

const EMBER_EVERY_MS = 30;
const FIRE_MAX = 32;
const STREAM_BALLS = 12;
const EMBER_TAIL_MS = 60;
// This frame's GL fire: instances, and the light of the biggest flame.
const fireBuf = new Float32Array(FIRE_MAX * FIRE_FLOATS);
let fireCount = 0;
let fireLit: FireLight | null = null;
// The flames' clock starts with each cast: a large time would push the noise past float precision.
let fireT0: number | null = null;

function queueFire(at: Anchor, alpha: number, kind: number, progress = 0) {
  if (fireCount === FIRE_MAX || alpha <= 0) return;
  fireBuf.set([at.x, at.y, at.r, alpha, kind, progress], fireCount * FIRE_FLOATS);
  fireCount++;
}

// The brightest light wins: one light a frame.
function lightFire(light: FireLight) {
  if (!fireLit || light.intensity * light.radius > fireLit.intensity * fireLit.radius) fireLit = light;
}
const FIRE_PUFF_AT = [0.3, 0.5, 0.7];

// Fire gathers at the mouth while charging. Head turned: a jet grows the way the head points, the ball at its tip
// detaches, flies to the frame edge and bursts there. Facing the camera: the ball swells at the mouth, flies at the
// camera and bursts full screen. Smoke follows. The face model runs until the ball is gone.
function drawFireball(frame: VideoFrame, t: number, step: FireballStep) {
  const { width, height } = canvas;
  if (step.jet > 0) fireMode ??= castMode(fireAim);
  // At the camera the face model stops after the charge; sideways it keeps following the head.
  if (step.face && fireMode !== "camera") {
    const landmarks = faceLandmarks(frame, t);
    fireOrigin = mouthSmooth.update(mouthAnchor(landmarks, width, height), t) ?? fireOrigin;
    fireAim = smoothAim(fireAim, headAim(landmarks, width, height));
  }
  const origin = launchPoint(fireOrigin, width, height);
  const active = step.jet > 0 && step.burst < 1;
  const start = performance.now();
  fireCount = 0;
  fireLit = null;
  ctx.save();
  if (step.charge > 0) drawFireCharge(origin, t, step.charge);
  drawEmbers(t);
  if (fireMode === "side" && fireAim) drawSideCast(origin, fireAim, t, step);
  else if (active) drawCameraCast(origin, t, step);
  if (step.smoke > 0 && fireMode !== "side") {
    if (compositor) queueFire({ x: width / 2, y: height / 2, r: Math.hypot(width, height) / 2 }, 0.35 * step.smoke, FIRE_KIND.smoke);
    else {
      ctx.globalCompositeOperation = "source-over";
      ctx.fillStyle = `rgba(60, 56, 52, ${0.35 * step.smoke})`;
      ctx.fillRect(0, 0, width, height);
    }
  }
  ctx.restore();
  const on = fireActive(step);
  if (!on) fireT0 = null;
  else fireT0 ??= t;
  if (compositor && fireCount) compositor.fire(fireBuf, fireCount, fireLit, t - (fireT0 ?? t));
  if (step.puffMs === null) {
    firePuffs = null;
    if (on) fireMs.push(performance.now() - start);
    return;
  }
  if (fireMode === "side" && fireAim) {
    const end = sideBallAt(origin, fireAim, 1);
    firePuffs ??= [spawnPuff(end.x, end.y, 1.5 * end.r, Math.random)];
  } else firePuffs ??= FIRE_PUFF_AT.map((f) => spawnPuff(f * width, 0.55 * height, 0.35 * width, Math.random));
  renderPuffs(firePuffs, step.puffMs);
  fireMs.push(performance.now() - start);
}

// The detached ball `u` of the way from the jet tip to the frame edge the head points at.
function sideBallAt(origin: Anchor, aim: Aim, u: number): Anchor {
  const { width, height } = canvas;
  const jet = breathFire(origin, aim, width, height, 1);
  return detachedBall(jet.ball, edgePoint(jet.tip, aim, width, height), height, u);
}

function drawSideCast(origin: Anchor, aim: Aim, t: number, step: FireballStep) {
  const { width, height } = canvas;
  if (step.jet > 0 && step.flight === 0) {
    const { ball } = breathFire(origin, aim, width, height, step.jet);
    drawStream(origin, ball, t, 1);
    drawFire(ball, t, 1);
  } else if (step.flight > 0 && step.flight < 1) {
    // The jet dies out behind the ball as it leaves.
    drawStream(origin, breathFire(origin, aim, width, height, 1).ball, t, 1 - step.flight);
    drawFire(sideBallAt(origin, aim, step.flight), t, 1);
  } else if (step.flight === 1 && step.burst < 1) drawBurst(burstFrame(sideBallAt(origin, aim, 1), step.burst), t, step.burst);
}

function drawCameraCast(origin: Anchor, t: number, step: FireballStep) {
  const { width, height } = canvas;
  const launch = { ...origin, r: 1.5 * origin.r };
  if (step.flight === 0) drawFire({ ...origin, r: origin.r * (0.5 + step.jet) }, t, 1);
  else if (step.flight < 1) drawFire(fireballBall(launch, width, height, step.flight), t, 1);
  else {
    // Burst on the screen: the fire fades under a flash (2D) or a shockwave and its light (GL).
    const alpha = 1 - step.burst;
    drawFire(fireballBall(launch, width, height, 1), t, alpha * alpha);
    const diag = Math.hypot(width, height);
    if (compositor) {
      const ring = shockRing({ x: width / 2, y: height / 2, r: 0.4 * diag }, step.burst);
      queueFire(ring, ring.alpha, FIRE_KIND.ring);
      lightFire({ x: width / 2, y: height / 2, radius: diag, intensity: 0.6 * alpha });
    } else {
      ctx.globalCompositeOperation = "lighter";
      ctx.fillStyle = `rgba(255, 200, 120, ${0.6 * alpha})`;
      ctx.fillRect(0, 0, width, height);
    }
  }
}

// An expanding fireball with a bright flash around it, fading out.
function drawBurst(burst: { x: number; y: number; r: number; alpha: number }, t: number, p: number) {
  if (burst.alpha <= 0) return;
  if (compositor) {
    queueFire(burst, burst.alpha, FIRE_KIND.burst, p);
    const ring = shockRing(burst, p);
    queueFire(ring, ring.alpha, FIRE_KIND.ring);
    lightFire(fireLight(burst, burst.alpha, canvas.height));
    glowDisc(burst.x, burst.y, burst.r * 0.45 * (1 - p), "255, 240, 200", 0.8 * burst.alpha);
    return;
  }
  drawFire(burst, t, burst.alpha);
  ctx.globalCompositeOperation = "lighter";
  const flash = ctx.createRadialGradient(burst.x, burst.y, 0, burst.x, burst.y, burst.r * 1.4);
  flash.addColorStop(0, `rgba(255, 230, 170, ${0.7 * burst.alpha})`);
  flash.addColorStop(1, "rgba(255, 120, 30, 0)");
  ctx.fillStyle = flash;
  ctx.fillRect(burst.x - burst.r * 1.4, burst.y - burst.r * 1.4, burst.r * 2.8, burst.r * 2.8);
}

const AIM_EASE = 0.3;
const AIM_MIN_TURN = 0.1;

// Eases toward the new aim so the stream sweeps instead of jittering; keeps the last one when the face is lost,
// and keeps the last direction when facing the camera (a near-zero normal points nowhere reliable).
function smoothAim(last: Aim | null, next: Aim | null): Aim | null {
  if (!next) return last;
  if (!last) return next;
  if (next.turn < AIM_MIN_TURN) return { ...last, turn: last.turn + (next.turn - last.turn) * AIM_EASE };
  const x = last.x + (next.x - last.x) * AIM_EASE;
  const y = last.y + (next.y - last.y) * AIM_EASE;
  const len = Math.hypot(x, y);
  return { x: len ? x / len : next.x, y: len ? y / len : next.y, turn: last.turn + (next.turn - last.turn) * AIM_EASE };
}

// A tapered jet of flame from the mouth to the ball; the fire shader makes it flicker.
function drawStream(mouth: Anchor, ball: Anchor, t: number, alpha: number) {
  for (const at of streamBalls(mouth, ball, STREAM_BALLS)) drawFire(at, t, alpha);
}

function drawFireCharge(origin: Anchor, t: number, charge: number) {
  const { width, height } = canvas;
  const radius = origin.r * (0.8 + 1.7 * charge);
  if (compositor) {
    // A small flame gathering at the mouth, lighting the face.
    queueFire({ x: origin.x, y: origin.y, r: 0.45 * radius }, charge, FIRE_KIND.ball);
    lightFire(fireLight({ x: origin.x, y: origin.y, r: radius }, charge, height));
    glowDisc(origin.x, origin.y, radius * 0.25, "255, 220, 150", 0.9 * charge);
  } else drawChargeGlow(origin, t, charge, radius, width, height);
  if (t - lastEmberMs < EMBER_EVERY_MS) return;
  lastEmberMs = t;
  const angle = Math.random() * Math.PI * 2;
  const dist = origin.r * (2 + 2 * Math.random());
  embers.push({ ember: { start: { x: origin.x + Math.cos(angle) * dist, y: origin.y + Math.sin(angle) * dist }, mouth: { x: origin.x, y: origin.y } }, born: t });
}

function drawChargeGlow(origin: Anchor, t: number, charge: number, radius: number, width: number, height: number) {
  ctx.globalCompositeOperation = "screen";
  const light = ctx.createRadialGradient(origin.x, origin.y, 0, origin.x, origin.y, origin.r * 6);
  light.addColorStop(0, `rgba(255, 140, 40, ${0.3 * charge})`);
  light.addColorStop(1, "rgba(255, 140, 40, 0)");
  ctx.fillStyle = light;
  ctx.fillRect(0, 0, width, height);
  ctx.globalCompositeOperation = "lighter";
  const flicker = 0.85 + 0.15 * Math.sin(t / 29);
  const glow = ctx.createRadialGradient(origin.x, origin.y, 0, origin.x, origin.y, radius);
  glow.addColorStop(0, `rgba(255, 240, 180, ${0.9 * charge * flicker})`);
  glow.addColorStop(0.4, `rgba(255, 140, 30, ${0.6 * charge * flicker})`);
  glow.addColorStop(1, "rgba(255, 60, 0, 0)");
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(origin.x, origin.y, radius, 0, Math.PI * 2);
  ctx.fill();
  glowDisc(origin.x, origin.y, radius * 0.4, "255, 220, 150", 0.9 * charge * flicker);
}

function drawEmbers(t: number) {
  if (!embers.length) return;
  ctx.globalCompositeOperation = "lighter";
  const alive: typeof embers = [];
  const g = glow();
  for (const e of embers) {
    const f = emberFrame(e.ember, t - e.born);
    if (!f) continue;
    alive.push(e);
    // A streak along its path: from where it was 60 ms ago.
    const tail = emberFrame(e.ember, Math.max(0, t - e.born - EMBER_TAIL_MS))!;
    const streak = new Path2D();
    streak.moveTo(tail.x, tail.y);
    streak.lineTo(f.x, f.y);
    ctx.lineCap = "round";
    ctx.lineWidth = 2;
    ctx.strokeStyle = `rgba(255, 190, 90, ${f.alpha})`;
    ctx.stroke(streak);
    if (g) {
      g.lineCap = "round";
      g.lineWidth = 2;
      g.strokeStyle = ctx.strokeStyle;
      g.stroke(streak);
    }
  }
  embers = alive;
}

// Fixed pseudo-random value in [0, 1) per flame and channel, so the flames keep their place frame to frame.
const flameRand = (i: number, k: number) => {
  const s = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453;
  return s - Math.floor(s);
};

// GL: a shader ball of rising flame that lights the scene. 2D: an opaque gradient body (it hides the
// person) and a bright flickering core. Both tap the core into the glow.
function drawFire(ball: Anchor, t: number, alpha: number) {
  if (compositor) {
    queueFire(ball, alpha, FIRE_KIND.ball);
    lightFire(fireLight(ball, alpha, canvas.height));
    glowDisc(ball.x, ball.y, ball.r * 0.45, "255, 240, 200", 0.8 * alpha);
    return;
  }
  ctx.globalCompositeOperation = "source-over";
  const wobble = ball.r * 0.04;
  const body = ctx.createRadialGradient(ball.x + Math.sin(t / 97) * wobble, ball.y + Math.sin(t / 131) * wobble, 0, ball.x, ball.y, ball.r);
  body.addColorStop(0, `rgba(255, 220, 120, ${alpha})`);
  body.addColorStop(0.55, `rgba(255, 110, 20, ${alpha})`);
  body.addColorStop(0.85, `rgba(200, 40, 0, ${0.85 * alpha})`);
  body.addColorStop(1, "rgba(120, 20, 0, 0)");
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.arc(ball.x, ball.y, ball.r, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalCompositeOperation = "lighter";
  const flicker = 0.8 + 0.2 * Math.sin(t / 37);
  const core = ctx.createRadialGradient(ball.x, ball.y, 0, ball.x, ball.y, ball.r * 0.45);
  core.addColorStop(0, `rgba(255, 255, 230, ${0.8 * alpha * flicker})`);
  core.addColorStop(1, "rgba(255, 200, 80, 0)");
  ctx.fillStyle = core;
  ctx.beginPath();
  ctx.arc(ball.x, ball.y, ball.r * 0.45, 0, Math.PI * 2);
  ctx.fill();
  glowDisc(ball.x, ball.y, ball.r * 0.45, "255, 240, 200", 0.8 * alpha * flicker);
}

// The log at its pose (dy a share of its height, angle in degrees, squash about the base centre, alpha) with its
// contact shadow: through the GL pass, else the lit sprite on the 2D canvas.
function drawLogAt(rect: LogRect, pose: { dy: number; angle: number; sx: number; sy: number; alpha: number }) {
  if (logFailed) return;
  const gl = glReveal();
  try {
    if (gl && !logAlbedo) logAlbedo = logCanvas(false);
    if (!gl && !logSprite) logSprite = logCanvas(true);
  } catch (err) {
    logError(`log sprite failed, plate only: ${err}`);
    logSprite = null;
    logAlbedo = null;
    logFailed = true;
    return;
  }
  const shade = logShadow(pose.dy);
  const shadow = { alpha: shade.alpha * pose.alpha, scale: shade.scale };
  if (gl && compositor && logAlbedo) {
    compositor.log({ albedo: logAlbedo, rect, ...pose, shadow, light: subLight ?? { tint: [1, 1, 1], level: 1, key: 0 } });
    logQueued = true;
    return;
  }
  if (!logSprite) return;
  const cx = rect.x + rect.w / 2;
  const base = rect.y + rect.h;
  ctx.save();
  ctx.fillStyle = `rgba(0, 0, 0, ${shadow.alpha})`;
  ctx.beginPath();
  ctx.ellipse(cx, base, 0.8 * rect.w * shadow.scale, 0.14 * rect.w * shadow.scale, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = pose.alpha;
  ctx.translate(cx, base + pose.dy * rect.h);
  ctx.rotate((pose.angle * Math.PI) / 180);
  ctx.scale(pose.sx, pose.sy);
  ctx.drawImage(logSprite, -rect.w / 2, -rect.h, rect.w, rect.h);
  ctx.restore();
}

function logCanvas(lit: boolean) {
  const c = new OffscreenCanvas(LOG_SPRITE.w, LOG_SPRITE.h);
  drawLog(c.getContext("2d")!, LOG_SPRITE.w, LOG_SPRITE.h, lit);
  return c;
}

// out = frame + (plate - frame) * alpha, alpha the person mask cut by the dissolve front: the plate
// covers the body from its outline inward.
function reveal(frame: VideoFrame, t: number, effect: Effect) {
  const plan = revealPlan(effect, hasPlate(), segmenter !== null);
  if (plan === "frame") return;
  const { width, height } = canvas;
  if (plan === "plate") {
    ctx.drawImage(matchedPlate(), 0, 0, width, height);
    return;
  }
  const start = performance.now();
  let masked = false;
  try {
    masked = segment(frame, t, effect.vanish);
  } catch (err) {
    // Inference can fail after a successful load (GPU context lost): drop the segmenter, keep the feed.
    logError(`segmenter failed, reveal off: ${err}`);
    if (segmenter) dispose(segmenter);
    segmenter = null;
  }
  segMs.push(performance.now() - start);
  if (!masked) return;
  if (revealCanvas.width !== width || revealCanvas.height !== height) {
    revealCanvas.width = width;
    revealCanvas.height = height;
  }
  revealCtx.globalCompositeOperation = "copy";
  revealCtx.drawImage(maskCanvas, 0, 0, width, height);
  revealCtx.globalCompositeOperation = "source-in";
  revealCtx.drawImage(matchedPlate(), 0, 0, width, height);
  ctx.drawImage(revealCanvas, 0, 0);
}


// The GL reveal: queues the plate, the mask bytes and the genjutsu for the compositor, which draws them
// over the scene. Nothing is queued while neither the plate nor the tint shows.
// The opaque GL reveal would cover the debug overlay drawn on the 2D canvas, so the overlay keeps the 2D reveal.
const glReveal = () => compositor !== null && !settings.debugOverlay;

function revealGl(frame: VideoFrame, t: number, effect: Effect) {
  let plan = revealPlan(effect, hasPlate(), segmenter !== null);
  if (plan === "blend") {
    const start = performance.now();
    let masked = false;
    try {
      masked = segment(frame, t, effect.vanish, true);
    } catch (err) {
      logError(`segmenter failed, reveal off: ${err}`);
      if (segmenter) dispose(segmenter);
      segmenter = null;
    }
    segMs.push(performance.now() - start);
    if (!masked) plan = "frame";
  }
  if (plan === "frame" && effect.atmosphere <= 0) return;
  const picture = currentBackdrop();
  const now = performance.now();
  const target = gainGrid.update(null);
  shownGrid ??= target.map((g) => [...g] as Gain);
  easeGrid(shownGrid, target, now - shownGridMs);
  shownGridMs = now;
  const { front, whole } = revealFront(effect.vanish);
  compositor!.reveal({
    plate: plan === "frame" ? null : (picture ?? plateCanvas),
    graded: !picture,
    mask: plan === "blend" ? revealMask : null,
    maskWidth: revealMaskSize.width,
    maskHeight: revealMaskSize.height,
    front,
    whole,
    gains: shownGrid,
    atmosphere: effect.atmosphere,
  });
  revealQueued = true;
}

// The ember band at mask size into the emissive canvas, so it blooms.
function emberGlow(times: Float32Array, bytes: Uint8Array, s: number, width: number, height: number) {
  const g = glow();
  if (!g) return;
  const { front, whole } = revealFront(s);
  if (whole >= 1) return;
  if (emberImage?.width !== width || emberImage.height !== height) emberImage = new ImageData(width, height);
  const px = emberImage.data;
  const [[, lo], [mid, m], [, hi]] = EMBER;
  let lit = false;
  for (let i = 0; i < times.length; i++) {
    const e = emberAt((front - times[i]) / REVEAL.soft, bytes[i * 4 + 1] / 255) * (1 - whole);
    const o = i * 4;
    if (e <= 0) {
      px[o + 3] = 0;
      continue;
    }
    const k = e < mid ? e / mid : (e - mid) / (1 - mid);
    const a = e < mid ? lo : m, b = e < mid ? m : hi;
    px[o] = (a[0] + (b[0] - a[0]) * k) * 255;
    px[o + 1] = (a[1] + (b[1] - a[1]) * k) * 255;
    px[o + 2] = (a[2] + (b[2] - a[2]) * k) * 255;
    px[o + 3] = e * 255;
    lit = true;
  }
  if (!lit) return;
  sizeTo(emberCanvas, width, height);
  emberCtx.putImageData(emberImage, 0, 0);
  g.drawImage(emberCanvas, 0, 0, canvas.width, canvas.height);
}

const replyGesture = (id: number, reply: GestureReply | null) => self.postMessage({ type: "gesture", id, reply } satisfies GestureWorkerReply);

function setRecordings(next: Recordings) {
  recordings = next;
  templates = {};
  for (const [jutsu, steps] of Object.entries(next) as [RecordedJutsu, NonNullable<Recordings[RecordedJutsu]>][]) {
    templates[jutsu] = steps.map((step) => step.map((x) => normalizePose(x.hands, x.aspect)!));
  }
  self.postMessage({ type: "status", gestures: gestureInfo() } satisfies StatusWorkerMessage);
}

function gestureInfo(): GestureReply["recorded"] {
  const out: GestureReply["recorded"] = {};
  for (const [jutsu, steps] of Object.entries(recordings) as [RecordedJutsu, NonNullable<Recordings[RecordedJutsu]>][]) {
    out[jutsu] = { samples: steps.flat().length, hands: steps[0][0].hands.length, steps: steps.length } satisfies GestureInfo;
  }
  return out;
}

// Every jutsu back to idle with nothing on screen: on a new camera session, and when jutsus are paused.
function resetJutsus() {
  gestures = newGestureDetector();
  candidate = null;
  seal = createSignSealDetector();
  freshSign = null;
  shownSign = null;
  machine = createVanishStateMachine(machineDeps);
  effects = createEffectController();
  clones = createCloneController();
  blade = createBladeController();
  resetBlade();
  resetFireball();
  resetDustCube();
  resetVortex();
  resetReaper();
  latched = "crowVanish";
  resetClones();
  subBox = null;
  subPuffs = null;
  subDust = null;
  subLight = null;
  logFailed = false;
  sizeTo(holoLayer, 1, 1);
  sizeTo(holoOverlay, 1, 1);
  holoBox = null;
  holoFace = null;
  holoMasked = false;
  boltOrigins = null;
  crows = null;
  feathers = null;
  tomoeSpin = createTomoeSpin();
  dissolveLock.reset();
  smoothBuf = undefined;
  dissolveNoise = null;
  eyeFocus = [];
  lastState = "IDLE";
}

// Called as the pause arrives, not on the next frame: frames may stall, and a resume must start from idle.
function pauseJutsus() {
  dropRecording("jutsus paused");
  resetJutsus();
  // A sign request in flight would land a pre-pause seal after resume: drop its reply.
  pendingSignId = null;
}

async function onGestureRequest({ type, id, jutsu, delayMs = 0 }: GestureRequest) {
  await gesturesLoading;
  // Re-read: another Meet tab may have recorded since this one loaded.
  if (type === GESTURE_STATUS) {
    setRecordings(await gestureStore.load());
    return replyGesture(id, { recorded: gestureInfo() });
  }
  if (type === GESTURE_DELETE) return deleteGesture(id, jutsu);
  const append = type === GESTURE_ADD_STEP;
  // Re-read: the gesture may have been recorded or deleted in another tab since this one loaded. Before the
  // checks below, so nothing changes between them and the start of the recording.
  if (append) setRecordings(await gestureStore.load());
  // Only the tab with a live camera answers a recording.
  if (performance.now() - lastFrameMs > CAMERA_LIVE_MS) return replyGesture(id, null);
  if (settings.paused) return replyGesture(id, { recorded: gestureInfo(), error: "jutsus are paused, resume them to record" });
  if (!isRecordedJutsu(jutsu)) return replyGesture(id, { recorded: gestureInfo(), error: "unknown jutsu" });
  if (!handLandmarker) return replyGesture(id, { recorded: gestureInfo(), error: "hand model unavailable" });
  if (recording) return replyGesture(id, { recorded: gestureInfo(), error: "already recording" });
  const error = append ? addStepError(recordings, jutsu) : null;
  if (error) return replyGesture(id, { recorded: gestureInfo(), error });
  const index = append ? recordings[jutsu]!.length : 0;
  const now = performance.now();
  recording = { id, jutsu, index, rec: createRecorder(RECORD_MS, RECORD_MIN_SAMPLES), lastMs: now, startMs: now + Math.max(0, delayMs) };
}

// Every engine tab answers: each one holds the same stored recordings, and each must stop firing the deleted gesture.
async function deleteGesture(id: number, jutsu: string | undefined) {
  if (!isRecordedJutsu(jutsu)) return replyGesture(id, { recorded: gestureInfo(), error: "unknown jutsu" });
  try {
    setRecordings(await gestureStore.update((stored) => withoutGesture(stored, jutsu)));
  } catch (err) {
    return replyGesture(id, { recorded: gestureInfo(), error: `gesture not deleted: ${err}` });
  }
  log(`gesture ${jutsu} deleted`);
  replyGesture(id, { recorded: gestureInfo() });
}

function dropRecording(error: string) {
  if (!recording) return;
  mustRelease = true;
  replyGesture(recording.id, { recorded: gestureInfo(), error });
  recording = null;
}

async function finishRecording(id: number, jutsu: RecordedJutsu, index: number, step: Exclude<RecordStep, { done: false }>) {
  if ("error" in step) return replyGesture(id, { recorded: gestureInfo(), error: step.error });
  const previous = recordings[jutsu]?.[index - 1];
  if (previous && samePose(step.samples, previous, GESTURE_ENTER)) return replyGesture(id, { recorded: gestureInfo(), error: `same pose as step ${index}, use another one` });
  // Merged over what is stored now, so a recording made in another Meet tab is kept.
  try {
    setRecordings(await gestureStore.update((stored) => withStep(stored, jutsu, step.samples, index)));
  } catch (err) {
    return replyGesture(id, { recorded: gestureInfo(), error: `gesture not saved: ${err}` });
  }
  log(`gesture ${jutsu} step ${recordings[jutsu]!.length} recorded: ${step.samples.length} frames, ${step.samples[0].hands.length} hand(s)`);
  replyGesture(id, { recorded: gestureInfo() });
}

// Feeds the recorder and measures how far the live hands are from each recording (also shown on the overlay).
function trackGestures(hands: NormalizedLandmark[][], t: number): Partial<Record<RecordedJutsu, number[]>> {
  const aspect = canvas.width / canvas.height;
  const points = hands.map((hand) => hand.map(({ x, y }) => ({ x, y })));
  // The gap runs from the end of the last frame's work to this frame's arrival, so the hand model's
  // own time (its first run in Firefox can exceed a second) does not count as a camera gap.
  if (recording && lastFrameMs - recording.lastMs > CAMERA_LIVE_MS) {
    log(`gesture recording dropped: ${Math.round(lastFrameMs - recording.lastMs)} ms between camera frames`);
    dropRecording("camera stopped");
  }
  if (recording) recording.lastMs = performance.now();
  // During the countdown the recording already blocks firing, but no sample is taken yet.
  if (recording && recording.lastMs >= recording.startMs) {
    const { id, jutsu, index } = recording;
    const step = recording.rec.push({ hands: points, aspect }, t);
    if (step.done) {
      recording = null;
      mustRelease = true;
      finishRecording(id, jutsu, index, step).catch((err) => replyGesture(id, { recorded: gestureInfo(), error: String(err) }));
    }
  }
  handCounts.push(hands.length, t);
  const live = normalizePose(points, aspect);
  shownGesture = {
    hands: hands.length,
    rows: (Object.entries(templates) as [RecordedJutsu, Float32Array[][]][]).map(([jutsu, steps]) => {
      const recordedHands = recordings[jutsu]![0][0].hands.length;
      // One distance per step: the closest of the frames recorded for it.
      const distances = steps.map((list) => (live ? Math.min(...list.map((tpl) => poseDistance(live, tpl))) : Infinity));
      return { jutsu, hands: recordedHands, distances, gap: handCounts.longestOff(recordedHands, t) };
    }),
  };
  return Object.fromEntries(shownGesture.rows.map((row) => [row.jutsu, row.distances]));
}

const replyPlate = (id: number, reply: PlateReply | null) => self.postMessage({ type: "plate", id, reply } satisfies PlateWorkerReply);

async function preview(full: OffscreenCanvas): Promise<string> {
  const height = Math.round((full.height * PREVIEW_WIDTH) / full.width);
  const small = new OffscreenCanvas(PREVIEW_WIDTH, height);
  small.getContext("2d")!.drawImage(full, 0, 0, PREVIEW_WIDTH, height);
  const blob = await small.convertToBlob({ type: "image/jpeg", quality: 0.8 });
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

async function plateStatus(): Promise<PlateReply> {
  await plateLoading;
  return plateCanvas ? { has: true, preview: await preview(plateCanvas) } : { has: false };
}

async function onPlateRequest({ type, id }: PlateRequest) {
  if (type !== PLATE_CAPTURE) return replyPlate(id, await plateStatus());
  if (performance.now() - lastFrameMs > CAMERA_LIVE_MS) return replyPlate(id, null);
  pendingCaptures.push(id);
}

// The raw frame, before any overlay, becomes the plate.
async function capturePlate(ids: number[]) {
  const { width, height } = canvas;
  const next: Plate = { width, height, data: ctx.getImageData(0, 0, width, height).data };
  try {
    await plates.save(next);
  } catch (err) {
    for (const id of ids) replyPlate(id, { has: hasRoom(), error: `plate not saved: ${err}` });
    return;
  }
  setPlate(next);
  const status = await plateStatus().catch((err) => ({ has: true, error: `plate saved, preview failed: ${err}` }));
  for (const id of ids) replyPlate(id, status);
}

function startSigner() {
  signer = new Worker(new URL("./signer.js", self.location.href).href);
  signer.onmessage = (event: MessageEvent<SignerReply>) => {
    const msg = event.data;
    if (msg.type === "ready") {
      signerState = "ready";
      log("hand-sign model ready");
    } else if (msg.type === "failed") {
      signerState = "failed";
      logError(`hand-sign model failed: ${msg.message}`);
    } else if (msg.id === pendingSignId) {
      pendingSignId = null;
      if (msg.type === "error") return fail(msg.message);
      signMs.push(msg.ms);
      freshSign = msg.sample;
      shownSign = msg.sample;
    }
  };
  signer.onerror = (event) => {
    signerState = "failed";
    logError(`hand-sign worker error: ${event.message}`);
  };
}

// One request in flight at a time; its result feeds the seal on the next frame after it lands.
function runSigner(frame: VideoFrame) {
  if (!signer || signerState !== "ready" || pendingSignId !== null) return;
  const { width, height } = letterboxSize(frame.displayWidth, frame.displayHeight);
  signCtx.fillStyle = "rgb(114, 114, 114)";
  signCtx.fillRect(0, 0, YOLOX_SIZE, YOLOX_SIZE);
  signCtx.drawImage(frame, 0, 0, width, height);
  const pixels = signCtx.getImageData(0, 0, YOLOX_SIZE, YOLOX_SIZE).data.buffer;
  pendingSignId = nextSignId++;
  signer.postMessage({ id: pendingSignId, pixels } satisfies SignerRequest, [pixels]);
}

const CUES: Record<JutsuId, [SoundCue, SoundCue]> = {
  crowVanish: ["vanish", "reappear"],
  shadowClones: ["clones", "clonesPop"],
  lightningBlade: ["blade", "bladeEnd"],
  substitution: ["substitution", "substitutionEnd"],
  fireball: ["fireball", "fireballEnd"],
  hologram: ["hologram", "hologramEnd"],
  dustCube: ["dustCube", "dustCubeEnd"],
  vortexVanish: ["vortex", "vortexEnd"],
  reaperSeal: ["reaper", "reaperEnd"],
};
// Played as the charge starts, for the jutsus that have one.
const CHARGE_CUES: Partial<Record<JutsuId, SoundCue>> = { fireball: "fireballCharge", dustCube: "dustCubeCharge", vortexVanish: "vortexCharge", reaperSeal: "reaperCharge" };

function draw(frame: VideoFrame, t: number) {
  if (canvas.width !== frame.displayWidth || canvas.height !== frame.displayHeight) {
    canvas.width = frame.displayWidth;
    canvas.height = frame.displayHeight;
    // Crows, feathers and bolts live in pixels of the old size: respawn them from the next mask.
    crows = null;
    feathers = null;
    boltOrigins = null;
    resetClones();
    resetBlade();
    subPuffs = null;
    subDust = null;
    resetFireball();
    resetDustCube();
    resetVortex();
    resetReaper();
  }
  const { width, height } = canvas;
  ctx.drawImage(frame, 0, 0, width, height);
  if (pendingCaptures.length) {
    capturePlate(pendingCaptures);
    pendingCaptures = [];
  }
  // Paused for a serious call (reset in pauseJutsus): the frame goes out as it came and no model runs.
  if (settings.paused) return;
  // A recorded crow vanish gesture replaces the seal, so the sign model is not run.
  if (!templates.crowVanish) runSigner(frame);
  // One hand model run per frame, shared by the blade, the recorder and the gestures; in IDLE, with
  // nothing else needing it, the gestures alone run it at most every 100 ms (the grace covers the rest).
  const idle = lastState === "IDLE";
  // The dust cube starts only from a recorded gesture, so the gestures already run them while it forms and aims.
  const needHands = recording !== null || (latched === "lightningBlade" && !idle);
  const gesturesOn = Object.keys(templates).length > 0;
  // The dust cube's, the vortex's and the reaper's person stays gone until the recast, minutes perhaps: wait for it at the idle rate.
  const waiting = idle || (lastState === "VANISHED" && (latched === "dustCube" || latched === "vortexVanish" || latched === "reaperSeal"));
  const runHands = needHands || (gesturesOn && (!waiting || t - lastHandRunMs >= IDLE_HAND_MS));
  if (runHands) lastHandRunMs = t;
  const hands = runHands ? handPoints(frame, t) : [];
  const distances = runHands ? trackGestures(hands, t) : null;
  const gesture = gestures.update(distances, t);
  // The seal and the gestures are ignored while one is recorded, so the pose starts nothing.
  const pick = pickSeal(lastState as VanishState, latched, seal.update(freshSign, t), gesture, templates.crowVanish !== undefined);
  freshSign = null;
  // A candidate that changed this frame restarts the arm hold, so a seal cannot arm another jutsu.
  const stable = !idle || pick.candidate === candidate;
  if (idle) candidate = pick.candidate;
  // After a recording the pose must be released first, so the recorded pose does not fire at once.
  if (mustRelease && !pick.sealed) mustRelease = false;
  const sealed = pick.sealed && stable && recording === null && !mustRelease;
  const state = machine.update(sealed, t);
  latched = activeJutsu(latched, lastState as VanishState, candidate ?? latched);
  const effect = applyJutsu(effects.update(state, t), settings.jutsus.crowVanish);
  const step = clones.update(state, t);
  const bladeStep = blade.update(state, t);
  const subStep = substitution.update(state, t);
  const fireStep = fireball.update(state, t);
  const holoStep = hologram.update(state, t);
  const cubeStep = dustCube.update(state, t);
  const vortexStep = vortex.update(state, t);
  const reaperStep = reaper.update(state, t);
  if (state !== lastState) {
    stateSinceMs = t;
    dissolveLock.reset();
    smoothBuf = undefined;
    dissolveNoise = null;
    // The substitution's plate took its colour at the swap, with the segmenter off since: no second rebuild.
    if (state === "VANISHED" && latched !== "substitution") {
      // The empty room takes its final color at once, small residual included, and keeps it.
      matchedAtMs = -Infinity;
      matchedGain = [0, 0, 0];
    }
    // A new crow vanish measures the room afresh, at once, not eased from the light of the last one.
    if (state === "VANISH" && latched === "crowVanish") {
      gainTracker.begin();
      gainGrid.begin();
      gainReadMs = -Infinity;
      matchedAtMs = -Infinity;
      shownGrid = null;
    }
    if (state === "IDLE" || state === "CHARGING") eyeFocus = [];
    // The dust cube never runs the segmenter, so no colour match is measured: show its room uncorrected rather
    // than with the gain left over from another jutsu in other light.
    if (state === "CHARGING" && latched === "dustCube") {
      gainTracker.reset();
      gainGrid.reset();
    }
    if (state === "IDLE") {
      resetClones();
      resetBlade();
      subBox = null;
      subPuffs = null;
      subDust = null;
      subLight = null;
      logFailed = false;
      resetFireball();
      // The full-size hologram layer is a few MB: give it back between casts.
      sizeTo(holoLayer, 1, 1);
      sizeTo(holoOverlay, 1, 1);
      holoBox = null;
      holoFace = null;
      holoMasked = false;
      resetDustCube();
      resetVortex();
      resetReaper();
    }
    const volume = cueVolume(settings.sound);
    const chargeCue = state === "CHARGING" ? CHARGE_CUES[latched] : undefined;
    if (volume !== null && chargeCue) {
      log(`cue ${chargeCue} (${latched}, ${state})`);
      send({ type: "cue", cue: chargeCue, volume, monitor: settings.sound.monitor });
    }
    if (volume !== null && (state === "VANISH" || state === "REAPPEAR")) {
      const appear = state === "VANISH";
      const cue = CUES[latched][appear ? 0 : 1];
      log(`cue ${cue} (${latched}, ${state})`);
      send({ type: "cue", cue, volume, monitor: settings.sound.monitor });
    }
  }
  lastState = state;
  frameBackdrop = pictureOn() ? backdropPlan(state, latched, { segmenter: segmenter !== null, settled: modelsSettled }) : "none";
  if (frameBackdrop !== "none") drawBackdrop(frame, t, frameBackdrop);
  if (latched === "shadowClones") {
    drawClones(frame, t, step);
    drawPuffs(step);
  } else if (latched === "lightningBlade") {
    drawBlade(frame, t, bladeStep, hands, gesture !== null, state === "VANISHED", state === "REAPPEAR");
  } else if (latched === "substitution") {
    drawSubstitution(frame, t, state, subStep);
  } else if (latched === "fireball") {
    drawFireball(frame, t, fireStep);
  } else if (latched === "hologram") {
    drawHologram(frame, t, holoStep);
  } else if (latched === "dustCube") {
    drawDustCube(t, cubeStep, hands, gesture !== null);
  } else if (latched === "vortexVanish") {
    drawVortex(frame, t, vortexStep);
  } else if (latched === "reaperSeal") {
    drawReaper(frame, t, state, reaperStep);
  } else {
    drawCrowVanish(frame, t, state, effect);
  }
  shownFps = fps.tick(t);
  if (settings.debugOverlay) drawDebug(state, sealed, effect);
}

// The emissive canvas for this frame, cleared on the first call, or null when there is no bloom. Each
// call hands it back scaled to the frame's coordinates, drawing "lighter", with no shadow.
function glow(): OffscreenCanvasRenderingContext2D | null {
  if (!compositor?.bloomReady) return null;
  const size = emissiveSize(canvas.width, canvas.height);
  if (!glowCanvas || glowCanvas.width !== size.width || glowCanvas.height !== size.height) {
    glowCanvas = new OffscreenCanvas(size.width, size.height);
    glowCtx = glowCanvas.getContext("2d", { alpha: false })!;
    glowFrame = false;
  }
  const g = glowCtx!;
  g.globalAlpha = 1;
  g.shadowBlur = 0;
  g.lineCap = "butt";
  g.lineJoin = "miter";
  if (!glowFrame) {
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalCompositeOperation = "source-over";
    g.fillStyle = "#000";
    g.fillRect(0, 0, size.width, size.height);
    glowFrame = true;
  }
  g.setTransform(size.width / canvas.width, 0, 0, size.height / canvas.height, 0, 0);
  g.globalCompositeOperation = "lighter";
  return g;
}

// A soft bright spot on the emissive canvas: the core of a light the 2D canvas draws with its halo.
function glowDisc(x: number, y: number, r: number, rgb: string, alpha: number) {
  const g = glow();
  if (!g || r < 1 || alpha <= 0) return;
  const disc = g.createRadialGradient(x, y, 0, x, y, r);
  disc.addColorStop(0, `rgba(${rgb}, ${alpha})`);
  disc.addColorStop(1, `rgba(${rgb}, 0)`);
  g.fillStyle = disc;
  g.fillRect(x - r, y - r, r * 2, r * 2);
}

// Hands the 2D canvas to the compositor, which puts the sprites on top. A lost context or no WebGL2
// leaves the frame on the 2D canvas.
function present() {
  const queued = compositor?.queued ?? 0;
  const emissive = glowFrame;
  glowFrame = false;
  const warp = vortexFrame;
  vortexFrame = false;
  const plan = compositePlan({ gl: compositor != null, matte: matteFrame, backdrop: frameBackdrop, overlay: overlayOn(), sprites: queued, transport: mode, emissive, fire: compositor?.fireQueued ?? 0, vortex: warp, bolt: compositor?.boltQueued ?? 0, reveal: revealQueued, holo: holoQueued, dust: dustQueued, log: logQueued, reaper: reaperQueued, clones: clonesQueued });
  revealQueued = false;
  holoQueued = false;
  dustQueued = false;
  logQueued = false;
  reaperQueued = "off";
  const fallback = reaperFallback;
  reaperFallback = null;
  clonesQueued = false;
  const uploadMs = matteUploadMs;
  matteFrame = false;
  matteUploadMs = 0;
  frameBackdrop = "none";
  if (plan.base === "person") matteFrames++;
  output = "2d";
  if (plan.output !== "gl" || !compositor) {
    // Lost between the draw and here (the loss event nulls the compositor): the seal still needs drawing.
    fallback?.();
    return;
  }
  const start = performance.now();
  cameraLevels = smoothLevels(cameraLevels, levelsTarget);
  compositor.setLevels(cameraLevels);
  try {
    if (compositor.present(canvas, plan, emissive ? glowCanvas : null)) {
      output = "gl";
      if (plan.base === "person" && !compositor.matteReady) log(`compositor: ${compositor.matteStatus}`);
      if (plan.layers.includes("bloom") && !compositor.bloomReady) log(`compositor: ${compositor.bloomStatus}`);
    }
    else {
      // The loss event may not reach a worker canvas: give up here too, so the next session retries.
      log("compositor: WebGL context lost, 2D output");
      loseCompositor();
    }
  } catch (err) {
    logError(`compositor failed, 2D output: ${err}`);
    loseCompositor();
  }
  if (output === "2d") fallback?.();
  glFrameMs = performance.now() - start + uploadMs;
}

function drawCrowVanish(frame: VideoFrame, t: number, state: VanishState, effect: Effect) {
  const crowsOn = settings.jutsus.crowVanish.crows;
  crowSpawnOpen = crowsOn && effect.segmenter && canSpawnCrows(effect.vanish, state === "REAPPEAR");
  // The eyes go under the reveal, so the plate covers the Sharingan as the face dissolves.
  if (effect.face) eyeGlow(frame, t, effect);
  if (glReveal()) revealGl(frame, t, effect);
  else reveal(frame, t, effect);
  drawAtmosphere(effect);
  if (!effect.segmenter) crows = null;
  if (effect.sinceVanishMs === null) feathers = null;
  if (crowsOn) drawSprites(effect, state === "REAPPEAR");
}

const JUTSU_SHORT: Record<RecordedJutsu, string> = { crowVanish: "vanish", shadowClones: "clones", lightningBlade: "blade", substitution: "subst", fireball: "fire", hologram: "holo", dustCube: "cube", vortexVanish: "vortex", reaperSeal: "reaper" };

// Probe readout for the recorded gestures: live hand count, then per recording its hand count, the
// distance to the live pose and the longest stretch in the last 5 s where the live count differed.
function drawGestureDebug() {
  if (recording) {
    ctx.fillText(`RECORDING ${JUTSU_SHORT[recording.jutsu]}`, 40, 250);
    return;
  }
  if (!shownGesture || shownGesture.rows.length === 0) return;
  shownGesture.rows.forEach((row, i) => {
    const distance = row.distances.map((d) => (Number.isFinite(d) ? d.toFixed(2) : "inf")).join("/");
    ctx.fillText(`${i === 0 ? `hands ${shownGesture!.hands}  ` : "         "}${JUTSU_SHORT[row.jutsu]} ${row.hands}h d ${distance} gap ${Math.round(row.gap)}ms`, 40, 250 + i * 50);
  });
}

// Meet mirrors the self view, so the debug text is drawn mirrored to read correctly for the developer
// (the other participants see it reversed; it is a developer tool).
function drawDebug(state: VanishState, sealed: boolean, effect: Effect) {
  ctx.save();
  ctx.translate(canvas.width, 0);
  ctx.scale(-1, 1);
  drawDebugText(state, sealed, effect);
  ctx.restore();
}

function drawDebugText(state: VanishState, sealed: boolean, effect: Effect) {
  const { height } = canvas;
  ctx.font = "bold 48px sans-serif";
  ctx.fillStyle = "white";
  ctx.fillText(`JUTSUCAM (${mode})  ${shownFps} fps`, 40, height - 40);
  ctx.font = "bold 64px sans-serif";
  ctx.fillStyle = state === "IDLE" ? "white" : "red";
  ctx.fillText(`${latched === "shadowClones" ? "CLONES " : latched === "lightningBlade" ? "BLADE " : latched === "substitution" ? "SUBST " : latched === "fireball" ? "FIRE " : latched === "hologram" ? "HOLO " : latched === "dustCube" ? "CUBE " : latched === "vortexVanish" ? "VORTEX " : latched === "reaperSeal" ? "REAPER " : ""}${state}${sealed ? "  SEAL" : ""}${(latched !== "crowVanish" && latched !== "substitution" && latched !== "dustCube" && latched !== "vortexVanish" && latched !== "reaperSeal") || hasPlate() ? "" : plate ? "  PLATE ASPECT" : "  NO PLATE"}`, 40, 90);
  ctx.font = "bold 40px monospace";
  ctx.fillStyle = "yellow";
  ctx.fillText(templates.crowVanish ? "sign replaced by gesture" : shownSign ? `sign ${signName(shownSign.classId)} ${shownSign.score.toFixed(2)}` : `sign model ${signerState}`, 40, 150);
  drawGestureDebug();
  if (latched === "lightningBlade") {
    const b = shownBlade;
    ctx.fillText(`power ${(b?.step.power ?? 0).toFixed(2)}  dim ${(b?.step.dim ?? 0).toFixed(2)}  hand ${b?.hand ? "Y" : "N"}  model ${handLandmarker ? "on" : "off"}`, 40, 200);
    return;
  }
  ctx.fillText(
    `glow ${effect.glow.toFixed(2)}  vanish ${effect.vanish.toFixed(2)}  face ${effect.face ? "Y" : "N"}  seg ${effect.segmenter ? "Y" : "N"}`,
    40,
    200,
  );
}

function report(t: number) {
  if (t - lastReportMs > 5000) {
    const avg = (xs: number[]) => (xs.length ? (xs.reduce((a, b) => a + b, 0) / xs.length).toFixed(1) : "-");
    log(`sign avg ${avg(signMs)} ms over ${signMs.length} runs, segment avg ${avg(segMs)} ms over ${segMs.length} frames, face avg ${avg(faceMs)} ms over ${faceMs.length} frames, hand avg ${avg(handMs)} ms over ${handMs.length} frames, crow avg ${avg(crowMs)} ms over ${crowMs.length} frames, atmosphere avg ${avg(atmosphereMs)} ms over ${atmosphereMs.length} frames, clone avg ${avg(cloneMs)} ms over ${cloneMs.length} frames, fire avg ${avg(fireMs)} ms over ${fireMs.length} frames, hologram avg ${avg(holoMs)} ms over ${holoMs.length} frames, dust cube avg ${avg(dustMs)} ms over ${dustMs.length} frames, vortex avg ${avg(vortexMs)} ms over ${vortexMs.length} frames, reaper avg ${avg(reaperMs)} ms over ${reaperMs.length} frames, gl avg ${avg(glMs)} ms over ${glMs.length} frames (matte ${matteFrames}), ${shownFps} fps`);
    if (!dustLite && dustMs.length && Number(avg(dustMs)) > DUST_LITE_MS) {
      dustLite = true;
      log(`dust cube over ${DUST_LITE_MS} ms a frame: fewer motes, no edge glow`);
    }
    if (!reaperLite && reaperMs.length && Number(avg(reaperMs)) > REAPER_LITE_MS) {
      reaperLite = true;
      log(`reaper over ${REAPER_LITE_MS} ms a frame: fewer hands, strands and flames, a lighter soul`);
    }
    if (!crowLite && crowMs.length && Number(avg(crowMs)) > CROW_LITE_MS) {
      crowLite = true;
      log(`crows over ${CROW_LITE_MS} ms a frame: half the swarm, no mid trail`);
    }
    signMs = [];
    segMs = [];
    faceMs = [];
    handMs = [];
    crowMs = [];
    atmosphereMs = [];
    cloneMs = [];
    fireMs = [];
    holoMs = [];
    dustMs = [];
    vortexMs = [];
    reaperMs = [];
    glMs = [];
    matteFrames = 0;
    lastReportMs = t;
  }
}

async function reply(t: number, timestamp: number) {
  const gl = output === "gl" ? compositor : null;
  if (mode === "frame") {
    const start = performance.now();
    const out = new VideoFrame(gl ? gl.canvas : canvas, { timestamp });
    if (gl) glMs.push(glFrameMs + performance.now() - start);
    const [msg, transfer] = await packFrame(out, "frame", t);
    send(msg, transfer);
    return;
  }
  const start = performance.now();
  const data = gl ? gl.read() : ctx.getImageData(0, 0, canvas.width, canvas.height).data;
  // gl avg is the whole GL cost of a frame: upload, draw and readback.
  if (gl) glMs.push(glFrameMs + performance.now() - start);
  const init: VideoFrameBufferInit = { format: "RGBA", codedWidth: canvas.width, codedHeight: canvas.height, timestamp };
  send({ type: "frame", t, buffer: data.buffer, init }, [data.buffer]);
}

async function onFrame(msg: Extract<EngineMessage, { type: "frame" }>) {
  lastFrameMs = performance.now();
  const frame = unpackFrame(msg);
  try {
    draw(frame, msg.t);
  } finally {
    frame.close();
    // Also on a throw, so sprites queued before it do not carry into the next frame.
    present();
  }
  await reply(msg.t, frame.timestamp);
  // After the reply, so paused frames (which return early from draw) still report the GL cost.
  report(msg.t);
}

function onPortMessage(this: MessagePort, event: MessageEvent<EngineMessage>) {
  if (this !== port) return;
  const msg = event.data;
  if (msg.type === "probe") {
    msg.frame?.close();
    send({ type: "probe", ok: true });
  } else if (msg.type === "mode") {
    mode = msg.mode;
  } else if (msg.type === "frame") {
    onFrame(msg).catch(fail);
  }
}

// Optional user sound files (sounds/vanish.mp3, sounds/reappear.mp3, gitignored): the page plays
// them instead of the generated crows. A missing file leaves the generated sound for that cue.
let soundFiles: Promise<[SoundCue, ArrayBuffer][]> | null = null;
const loadSoundFiles = () =>
  Promise.all(
    (["vanish", "reappear", "clones", "clonesPop", "blade", "bladeEnd", "substitution", "substitutionEnd", "fireballCharge", "fireball", "fireballEnd", "hologram", "hologramEnd", "dustCubeCharge", "dustCube", "dustCubeEnd", "vortexCharge", "vortex", "vortexEnd", "reaperCharge", "reaper", "reaperEnd"] as const).map((cue) =>
      fetch(`sounds/${cue}.mp3`)
        .then((r) => (r.ok ? r.arrayBuffer() : null))
        .catch(() => null)
        .then((bytes) => (bytes ? ([cue, bytes] as [SoundCue, ArrayBuffer]) : null)),
    ),
  ).then((found) => found.filter((f): f is [SoundCue, ArrayBuffer] => f !== null));

function sendSoundFiles(to: MessagePort) {
  soundFiles ??= loadSoundFiles();
  soundFiles.then((files) => {
    if (port !== to) return;
    for (const [cue, bytes] of files) {
      const copy = bytes.slice(0);
      send({ type: "sound", cue, bytes: copy }, [copy]);
    }
    log(`sound files: ${files.map(([cue]) => cue).join(", ") || "none, using generated crows"}`);
  });
}

// One page connection at a time: a new pipeline (camera toggle) replaces the previous port.
self.onmessage = (event: MessageEvent) => {
  if (event.data?.type === SETTINGS) {
    const wasPaused = settings.paused;
    const wasShown = pictureOn();
    settings = event.data.settings;
    // Switched between the picture and the room: the room's colour match starts afresh.
    if (pictureOn() !== wasShown) {
      gainTracker.reset();
      gainGrid.reset();
      matchedAtMs = -Infinity;
      backdropMasked = false;
    }
    if (settings.paused && !wasPaused) pauseJutsus();
    send({ type: "logs", on: settings.consoleLogs });
    return;
  }
  if (event.data?.type === BACKGROUND) {
    setPicture(event.data.dataUrl).catch((err) => logError(`background picture not loaded: ${err}`));
    return;
  }
  if (event.data?.type === GESTURE_STATUS || event.data?.type === GESTURE_RECORD || event.data?.type === GESTURE_ADD_STEP || event.data?.type === GESTURE_DELETE) {
    onGestureRequest(event.data).catch((err) => replyGesture(event.data.id, { recorded: gestureInfo(), error: String(err) }));
    return;
  }
  if (event.data?.type === PLATE_STATUS || event.data?.type === PLATE_CAPTURE) {
    onPlateRequest(event.data).catch((err) => replyPlate(event.data.id, { has: hasRoom(), error: String(err) }));
    return;
  }
  if (event.data?.type !== CONNECT) return;
  port?.close();
  resetSession();
  port = event.ports[0];
  port.onmessage = onPortMessage;
  // A VideoFrame from another agent cluster cannot be deserialized here: tell the page to copy pixels.
  port.onmessageerror = () => send({ type: "probe", ok: false });
  send({ type: "logs", on: settings.consoleLogs });
  log("worker connected");
  sendSoundFiles(port);
  if (!signer) startSigner();
  ensureCompositor();
  modelsLoading ??= loadModels();
};
