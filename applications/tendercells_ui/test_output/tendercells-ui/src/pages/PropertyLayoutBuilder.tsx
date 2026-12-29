// PropertyLayoutBuilder.tsx - Yard/property CRUD and simulation layout editor
import { useEffect, useMemo, useRef, useState, useCallback } from 'react';
import {
  Box,
  Paper,
  Typography,
  Grid,
  Button,
  TextField,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Stack,
  MenuItem,
  Chip,
  Divider,
  IconButton,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  Badge,
  alpha,
} from '@mui/material';
import {
  Delete as DeleteIcon,
  Edit as EditIcon,
  Grass as GrassIcon,
  Gesture as GestureIcon,
  PlayArrow as PlayArrowIcon,
  Stop as StopIcon,
  ArrowUpward as ArrowUpIcon,
  ArrowDownward as ArrowDownIcon,
  ArrowBack as ArrowLeftIcon,
  ArrowForward as ArrowRightIcon,
  GridOn as GridOnIcon,
  GridOff as GridOffIcon,
  Layers as LayersIcon,
  Agriculture as AgricultureIcon,
  Visibility as VisibilityIcon,
  VisibilityOff as VisibilityOffIcon,
  Terrain as TerrainIcon,
  Security as SecurityIcon,
} from '@mui/icons-material';
import {
  ALL_SHAPES,
  HARDWARE_TYPES,
  ITEM_COLORS,
  OBSTACLE_DEFAULT_SHAPES,
  OBSTACLE_TYPES,
  PRODUCT_DIMENSIONS,
  SHAPE_LABELS,
  loadPropertyLayout,
  savePropertyLayout,
  PROPERTY_LAYOUT_EVENT,
  MOBILE_ROBOT_TYPES,
  computeMountPosition,
  type PropertyLayoutState,
  type HardwareType,
  type ItemShape,
  type ObstacleType,
  type PropertyConfig,
  type PropertyItem,
  type PropertyItemKind,
} from '../components/property/propertyLayoutStore';
import Viewport3D from '../components/viewport/Viewport3D';
import { getTwinSelection, selectTwinItem, useTwinSelection, type SelectionSource } from '../lib/twin/twinSelection';
import { setPatrolSimActive } from '../lib/yard/patrolSim';
import { TerrainEditorPanel, TerrainSvgLayer } from '../components/property/TerrainLayer';
import WatchTowerSvgLayer from '../components/property/WatchTowerLayer';
import { useYardEvents } from '../hooks/useYardEvents';
import FarmBotBridgePanel from '../components/garden/FarmBotBridgePanel';
import RobotZonesDialog from '../components/property/RobotZonesDialog';
import BoundaryPanel, { BoundarySvgLayer } from '../components/property/BoundaryPanel';
import TwinInspector from '../components/property/TwinInspector';
import { trackDemo } from '../lib/demo/track';
import DetectionsSvgLayer, { type RoverMarker } from '../components/yard/DetectionsSvgLayer';
import { getSimRover } from '../lib/yard/roverSim';
import { WEED_ROVER_TYPES, YARD_LIVE } from '../lib/yard/yardTypes';
import { saveModelFile } from '../lib/three/modelStore';
import { hfModelUrl } from '../lib/three/huggingFace';
import { useProducts } from '../hooks/useProducts';
import { isDemoSeeded } from '../services/demo/demoEnvironment';
import './PropertyLayoutBuilder.css';

// ProductFamily values that map directly to HardwareType keys in PRODUCT_DIMENSIONS
const FAMILY_TO_HW_TYPE: Partial<Record<string, HardwareType>> = {
  'chicken-tender': 'chicken-tender',
  'roaming-roost':  'roaming-roost',
  'duck-dock':      'duck-dock',
  'goat-guardian':  'goat-guardian',
  'bunny-burrow':   'bunny-burrow',
  'turkey-tower':   'turkey-tower',
  'pigeon-palace':  'pigeon-palace',
  'predator-monitor': 'watchtower',
  'rail-system':    'rail-module',
  'sensor-pod':     'sensor',
  'camera-kit':     'camera-kit',
};

type LayoutMode = 'edit' | 'simulation';

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max);
const snapToStep = (val: number, step: number) => Math.round(val / step) * step;

const TYPE_LABELS: Record<string, string> = {
  'chicken-tender': 'Chicken Tender™',
  'roaming-roost': 'Roaming Roost™',
  'duck-dock': 'Duck Dock™',
  'bunny-burrow': 'Bunny Burrow™',
  'goat-guardian': 'Goat Guardian™',
  'turkey-tower': 'Turkey Tower™',
  'pigeon-palace': 'Pigeon Palace™',
  watchtower: 'WatchTower AI™',
  'farmbot-genesis': 'Garden — Genesis',
  'farmbot-genesis-xl': 'Garden — Genesis XL',
  aquaponics: 'Garden — Aquaponics',
  hydroponics: 'Garden — Hydroponics',
  greenhouse: 'Garden — Greenhouse',
  'community-custom': 'Community Custom',
  'camera-kit': 'Camera Node',
  tree: 'Tree',
  bush: 'Bush',
  'crop-row': 'Crop Row',
  rock: 'Rock',
  pond: 'Pond',
  garden: 'Garden',
  'no-go-zone': 'No-Go Zone',
  'weed-rover': 'Weed Rover',
  'water-point': 'Water Point',
  'robot-mower': 'Robot Mower',
  fence: 'Fence',
};

// FarmBot-aligned garden device types (a sub-group of HARDWARE_TYPES)
const GARDEN_HW_TYPES = new Set<string>([
  'farmbot-genesis', 'farmbot-genesis-xl', 'aquaponics', 'hydroponics', 'greenhouse',
]);

// Any garden on the map can be handed to FarmBot: garden devices plus plain
// garden plots / crop rows drawn as obstacles.
const isGardenItem = (item: { type: string }) =>
  GARDEN_HW_TYPES.has(item.type) || item.type === 'garden' || item.type === 'crop-row';

// Above this, warn before attaching: big GLBs are slow to parse on phones.
const MAX_MODEL_BYTES = 60 * 1024 * 1024;

/** Type-specific copy for the "attach a 3D model" block in the item editor. */
function modelAttachCopy(type: string, label: string): { title: string; fallback: string } {
  if (GARDEN_HW_TYPES.has(type)) return { title: '🌱 Import full 3D scene (Genesis world)', fallback: `the built-in ${label}` };
  if (MOBILE_ROBOT_TYPES.has(type as HardwareType)) return { title: '🤖 Attach robot model', fallback: `the built-in ${label} shape` };
  return { title: `📦 Attach ${label} 3D model`, fallback: `the built-in ${label} shape` };
}

// Obstacle types that the Roaming Roost must avoid
const ROAMING_BLOCKED_TYPES = new Set(['tree', 'rock', 'pond', 'fence', 'no-go-zone']);

type FtPoint = { x: number; y: number };
type FtRect = { x: number; y: number; width: number; depth: number };

const cross2d = (a: FtPoint, b: FtPoint, c: FtPoint) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);

const segmentsIntersect = (p1: FtPoint, p2: FtPoint, p3: FtPoint, p4: FtPoint): boolean => {
  const d1 = cross2d(p3, p4, p1);
  const d2 = cross2d(p3, p4, p2);
  const d3 = cross2d(p1, p2, p3);
  const d4 = cross2d(p1, p2, p4);
  return ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0));
};

const pointInRect = (p: FtPoint, r: FtRect): boolean =>
  p.x >= r.x && p.x <= r.x + r.width && p.y >= r.y && p.y <= r.y + r.depth;

/** True if the drawn segment p1→p2 crosses (or lands inside) a no-go/obstacle footprint. */
const segmentIntersectsRect = (p1: FtPoint, p2: FtPoint, r: FtRect): boolean => {
  if (pointInRect(p1, r) || pointInRect(p2, r)) return true;
  const corners: FtPoint[] = [
    { x: r.x, y: r.y }, { x: r.x + r.width, y: r.y },
    { x: r.x + r.width, y: r.y + r.depth }, { x: r.x, y: r.y + r.depth },
  ];
  for (let i = 0; i < 4; i++) {
    if (segmentsIntersect(p1, p2, corners[i], corners[(i + 1) % 4])) return true;
  }
  return false;
};

export default function PropertyLayoutBuilder() {
  const initial = useMemo(loadPropertyLayout, []);
  const [property, setProperty] = useState<PropertyConfig>(initial.property);
  const [items, setItems] = useState<PropertyItem[]>(initial.items);
  // FIX(2026-12-29): the selection is shared with the 3D twin and the info panels
  // (lib/twin/twinSelection.ts): a tap on the map selects, highlights and frames the item in
  // the twin and sets its model level; a tap in the twin selects it here.
  const twinSelection = useTwinSelection();
  const selectedItemId = twinSelection.itemId;
  const setSelectedItemId = useCallback((id: string | null, source: SelectionSource = 'map') => selectTwinItem(id, source), []);
  useEffect(() => {
    // Default to the first item without counting it as a user pick (no camera jump).
    if (!getTwinSelection().itemId && initial.items[0]) selectTwinItem(initial.items[0].id, 'init');
  }, [initial.items]);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<PropertyItem | null>(null);
  const [layoutMode, setLayoutMode] = useState<LayoutMode>('edit');
  const [hfModelInput, setHfModelInput] = useState('');
  const [hfModelError, setHfModelError] = useState<string | null>(null);
  const [draggingItemId, setDraggingItemId] = useState<string | null>(null);
  // Grab offset (feet) between pointer and item origin at drag start —
  // keeps the cursor locked to the exact point that was clicked on the item.
  const [dragOffset, setDragOffset] = useState<{ dx: number; dy: number } | null>(null);
  const [snapEnabled, setSnapEnabled] = useState(true);
  const [dragSnapPos, setDragSnapPos] = useState<{ x: number; y: number; width: number; depth: number } | null>(null);
  const [hoverPos, setHoverPos] = useState<{ x: number; y: number } | null>(null);
  const [showRoamingLayer, setShowRoamingLayer] = useState(false);
  const [showTerrainLayer, setShowTerrainLayer] = useState(true);
  const [showPredatorLayer, setShowPredatorLayer] = useState(true);
  // Draw-to-patrol: click "Draw Path" then drag across the map to author a roaming-roost's
  // patrolPath by hand, the same way a person would sketch a route with a finger on a
  // touchscreen. drawnPath is feet-space points captured while the pointer is held down;
  // it commits onto the selected item's PropertyItem.patrolPath on pointer-up.
  const [isDrawingPath, setIsDrawingPath] = useState(false);
  const [drawnPath, setDrawnPath] = useState<Array<{ x: number; y: number }>>([]);
  // Items whose patrol route is currently playing back in the 3D viewport
  // (Simulate Route button). Transient - mirrored into patrolSim.ts so
  // Viewport3D's animation loop can read it without this component re-rendering it.
  const [simulatingIds, setSimulatingIds] = useState<Set<string>>(new Set());

  const { products } = useProducts();
  // Predator detections for the WatchTower layer (only polled while the layer is on).
  const watchtowerItems = useMemo(() => (showPredatorLayer ? items.filter((i) => i.type === 'watchtower') : []), [items, showPredatorLayer]);
  const { flags: towerFlags } = useYardEvents(watchtowerItems);
  // Rover weed patrol / robot sightings placed on the map by property position.
  const [showDetectionsLayer, setShowDetectionsLayer] = useState(true);
  const roverItems = useMemo(() => (showDetectionsLayer ? items.filter((i) => i.kind === 'hardware' && WEED_ROVER_TYPES.has(i.type)) : []), [items, showDetectionsLayer]);
  const { flags: roverFlags, robots: roverStates } = useYardEvents(roverItems);
  const roverMarkers: RoverMarker[] = roverItems.flatMap((i) => {
    const st = YARD_LIVE ? roverStates[i.id] : getSimRover(i.id);
    return st?.pose && (YARD_LIVE || st.pass?.running)
      ? [{ itemId: i.id, name: i.name, xFt: st.pose.xFt, yFt: st.pose.yFt, headingDeg: st.pose.headingDeg, running: !!st.pass?.running }] : [];
  });

  // Stop any running patrol playback when leaving simulation mode (or unmounting) -
  // otherwise a rover would keep "driving" in the 3D view after the button that
  // started it is no longer on screen. Reads the ref (not the `simulatingIds` state)
  // so this effect only reacts to `layoutMode`, never to a sim it just started/stopped.
  const simulatingIdsRef = useRef(simulatingIds);
  simulatingIdsRef.current = simulatingIds;
  useEffect(() => {
    if (layoutMode === 'simulation') return;
    simulatingIdsRef.current.forEach((id) => setPatrolSimActive(id, false));
    setSimulatingIds(new Set());
  }, [layoutMode]);
  useEffect(() => () => { simulatingIdsRef.current.forEach((id) => setPatrolSimActive(id, false)); }, []);

  // Sync layout items to registered Firestore products.
  // Match priority: 1) existing item with matching productId (stable 1:1 link)
  //                 2) unlinked item of same hwType (first-use claim)
  //                 3) add new item for product with no layout slot yet
  // Preserves user x/y positions. Writes productId + deviceId onto items so
  // the 3D viewport and labels can show the correct registered device per slot.
  useEffect(() => {
    if (!products || products.length === 0) return;
    setItems(prev => {
      const next = [...prev];
      const claimedItemIds = new Set<string>();

      for (const product of products) {
        const family = product.metadata?.product_family as string | undefined;
        let hwType = family ? FAMILY_TO_HW_TYPE[family] : undefined;
        // No built-in family (community-custom, or anything else the registration
        // modal's "DIY" templates set) - place it generically IF the user checked
        // "Property Simulation" for it. That checkbox is the actual opt-in; the
        // family string alone can't be, since community-custom also covers things
        // that were never meant to sit on the yard map (e.g. a drone monitor).
        if (!hwType && product.metadata?.property_simulation_enabled) hwType = 'community-custom';
        if (!hwType || !(hwType in PRODUCT_DIMENSIONS)) continue;

        const spec = PRODUCT_DIMENSIONS[hwType];
        const w = Number(product.metadata?.enclosure_width_ft ?? spec.width);
        const d = Number(product.metadata?.enclosure_depth_ft ?? spec.depth);
        const deviceLabel = product.device_id ?? product.id;

        // 1. Try exact productId match (already linked from a previous sync)
        let targetIdx = next.findIndex(
          it => it.kind === 'hardware' && it.productId === product.id
        );

        // 2. Fall back: first unlinked item of matching hwType
        if (targetIdx < 0) {
          targetIdx = next.findIndex(
            it => it.kind === 'hardware' && it.type === hwType && !it.productId && !claimedItemIds.has(it.id)
          );
        }

        if (targetIdx >= 0) {
          claimedItemIds.add(next[targetIdx].id);
          next[targetIdx] = {
            ...next[targetIdx],
            width: w,
            depth: d,
            shape: spec.shape,
            productId: product.id,
            deviceId: deviceLabel,
            name: product.product_name || next[targetIdx].name,
          };
        } else {
          // 3. No slot exists — add one positioned away from existing items
          const newId = `item-${product.id}`;
          if (!next.some(it => it.id === newId)) {
            const col = next.filter(it => it.kind === 'hardware').length % 4;
            const row = Math.floor(next.filter(it => it.kind === 'hardware').length / 4);
            claimedItemIds.add(newId);
            next.push({
              id: newId,
              kind: 'hardware',
              name: product.product_name,
              type: hwType,
              shape: spec.shape,
              x: 5 + col * (w + 2),
              y: 5 + row * (d + 2),
              width: w,
              depth: d,
              productId: product.id,
              deviceId: deviceLabel,
            });
          }
        }
      }

      // Cameras mounted on another product (metadata.mounted_on_product_id -
      // the "package" registration flow, e.g. Chicken Tender + Camera) sit at
      // their parent's location, not an independently cascaded slot - they
      // read as one physical thing. This always re-snaps the mount, even
      // after a manual drag: a mounted camera doesn't have its own
      // free-standing position to remember.
      for (const product of products) {
        const parentProductId = product.metadata?.mounted_on_product_id as string | undefined;
        if (!parentProductId) continue;
        const cameraIdx = next.findIndex(it => it.kind === 'hardware' && it.productId === product.id);
        const parentItem = next.find(it => it.kind === 'hardware' && it.productId === parentProductId);
        if (cameraIdx < 0 || !parentItem) continue;
        const cameraItem = next[cameraIdx];
        const mount = computeMountPosition(parentItem, cameraItem);
        if (cameraItem.x !== mount.x || cameraItem.y !== mount.y) {
          next[cameraIdx] = { ...cameraItem, x: mount.x, y: mount.y };
        }
      }

      return next;
    });
  }, [products]);

  const selectedItem = items.find((item) => item.id === selectedItemId) || null;
  const mapWidth = 900;
  const mapHeight = Math.max(420, Math.round((property.depthFt / property.widthFt) * mapWidth));
  const scaleX = mapWidth / property.widthFt;
  const scaleY = mapHeight / property.depthFt;
  const hardwareCount = items.filter((i) => i.kind === 'hardware').length;
  const majorStep = property.gridStepFt >= 10 ? property.gridStepFt : property.gridStepFt * 5;

  useEffect(() => {
    savePropertyLayout({ property, items });
  }, [property, items]);

  useEffect(() => { trackDemo('property_viewed', { from: 'layout' }); }, []);

  // FIX(2026-09-27): the 3D view's Terrain menu saves the layout too, but this editor
  // never listened, so its next save overwrote the choice. Adopt the base terrain from
  // other views (only that field, and only when it differs - no save loop).
  useEffect(() => {
    const onLayout = (event: Event) => {
      const next = (event as CustomEvent<PropertyLayoutState>).detail?.property?.terrain;
      setProperty((p) => (next && p.terrain !== next ? { ...p, terrain: next } : p));
    };
    window.addEventListener(PROPERTY_LAYOUT_EVENT, onLayout);
    return () => window.removeEventListener(PROPERTY_LAYOUT_EVENT, onLayout);
  }, []);

  // Keyboard arrow nudge for selected item
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (!selectedItem || dialogOpen) return;
      const step = property.gridStepFt;
      const dirs: Record<string, [number, number]> = {
        ArrowUp: [0, -step], ArrowDown: [0, step],
        ArrowLeft: [-step, 0], ArrowRight: [step, 0],
      };
      if (dirs[e.key]) {
        e.preventDefault();
        const [dx, dy] = dirs[e.key];
        nudgeItem(selectedItem.id, selectedItem.x + dx, selectedItem.y + dy);
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedItem, dialogOpen, property.gridStepFt]);

  const updateProperty = (updates: Partial<PropertyConfig>) => {
    const nextProperty = {
      ...property,
      ...updates,
      widthFt: Math.max(20, updates.widthFt ?? property.widthFt),
      depthFt: Math.max(20, updates.depthFt ?? property.depthFt),
      gridStepFt: Math.max(1, updates.gridStepFt ?? property.gridStepFt),
    };
    setProperty(nextProperty);
    setItems((current) =>
      current.map((item) => ({
        ...item,
        x: clamp(item.x, 0, Math.max(0, nextProperty.widthFt - item.width)),
        y: clamp(item.y, 0, Math.max(0, nextProperty.depthFt - item.depth)),
      }))
    );
  };

  const openAddDialog = (kind: PropertyItemKind) => {
    const type: HardwareType | ObstacleType = kind === 'hardware' ? 'chicken-tender' : 'tree';
    const dims = kind === 'hardware' ? PRODUCT_DIMENSIONS['chicken-tender'] : { width: 8, depth: 8, shape: 'circle' as ItemShape };
    setEditingItem({
      id: `item-${Date.now()}`,
      kind,
      name: kind === 'hardware' ? 'Chicken Tender' : 'New Obstacle',
      type,
      shape: dims.shape,
      x: 5,
      y: 5,
      width: dims.width,
      depth: dims.depth,
    });
    setDialogOpen(true);
  };

  // Add a garden (FarmBot-aligned). Defaults to a Genesis bed; user can switch type
  // or import a full 3D "Genesis" world via the model import in the dialog.
  const openAddGarden = () => {
    const dims = PRODUCT_DIMENSIONS['farmbot-genesis'];
    setEditingItem({
      id: `item-${Date.now()}`,
      kind: 'hardware',
      name: 'Garden (Genesis)',
      type: 'farmbot-genesis',
      shape: dims.shape,
      x: 5,
      y: 5,
      width: dims.width,
      depth: dims.depth,
    });
    setDialogOpen(true);
  };

  const openEditDialog = (item: PropertyItem) => {
    setEditingItem({ ...item });
    setDialogOpen(true);
  };

  const saveItem = () => {
    if (!editingItem) return;
    const cleanItem = {
      ...editingItem,
      name: editingItem.name.trim() || 'Unnamed',
      x: clamp(editingItem.x, 0, Math.max(0, property.widthFt - editingItem.width)),
      y: clamp(editingItem.y, 0, Math.max(0, property.depthFt - editingItem.depth)),
      width: Math.max(1, editingItem.width),
      depth: Math.max(1, editingItem.depth),
    };
    setItems((current) => {
      const exists = current.some((item) => item.id === cleanItem.id);
      return exists ? current.map((item) => (item.id === cleanItem.id ? cleanItem : item)) : [...current, cleanItem];
    });
    setSelectedItemId(cleanItem.id);
    setEditingItem(null);
    setDialogOpen(false);
  };

  const deleteItem = (itemId: string) => {
    setItems((current) => current.filter((item) => item.id !== itemId));
    if (selectedItemId === itemId) setSelectedItemId(null);
  };

  // Core move — always snaps to gridStepFt or step=1 depending on doSnap flag
  const moveItemSnap = useCallback((itemId: string, x: number, y: number, doSnap: boolean) => {
    const step = doSnap ? property.gridStepFt : 1;
    setItems((current) =>
      current.map((item) =>
        item.id === itemId
          ? {
              ...item,
              x: clamp(snapToStep(x, step), 0, Math.max(0, property.widthFt - item.width)),
              y: clamp(snapToStep(y, step), 0, Math.max(0, property.depthFt - item.depth)),
            }
          : item
      )
    );
  }, [property.gridStepFt, property.widthFt, property.depthFt]);

  // Nudge (keyboard / arrow buttons) always snaps to grid
  const nudgeItem = useCallback((itemId: string, x: number, y: number) => {
    moveItemSnap(itemId, x, y, true);
  }, [moveItemSnap]);

  // Convert client (screen) coords to yard feet relative to the SVG canvas.
  const pointerToFt = (clientX: number, clientY: number, svg: SVGSVGElement) => {
    const rect = svg.getBoundingClientRect();
    return {
      x: ((clientX - rect.left) / rect.width) * property.widthFt,
      y: ((clientY - rect.top) / rect.height) * property.depthFt,
    };
  };

  const getPointerPosition = (event: React.PointerEvent<SVGSVGElement>) =>
    pointerToFt(event.clientX, event.clientY, event.currentTarget);

  const handlePointerMove = (event: React.PointerEvent<SVGSVGElement>) => {
    const pointer = getPointerPosition(event);
    setHoverPos({ x: Math.round(pointer.x * 10) / 10, y: Math.round(pointer.y * 10) / 10 });

    if (isDrawingPath && event.buttons === 1) {
      const point = { x: Math.round(pointer.x * 10) / 10, y: Math.round(pointer.y * 10) / 10 };
      const blockedRects = items.filter((it) => it.kind === 'obstacle' && ROAMING_BLOCKED_TYPES.has(it.type));
      setDrawnPath((prev) => {
        if (prev.length && prev[prev.length - 1].x === point.x && prev[prev.length - 1].y === point.y) return prev;
        // Reject a segment that would cross a no-go zone / obstacle - stops the drawn
        // path at the obstacle's edge instead of cutting through it.
        if (prev.length && blockedRects.some((r) => segmentIntersectsRect(prev[prev.length - 1], point, r))) return prev;
        return [...prev, point];
      });
      return;
    }

    if (!draggingItemId) return;
    const item = items.find((candidate) => candidate.id === draggingItemId);
    if (!item) return;
    // Subtract the grab offset so the clicked point stays under the cursor.
    // Fallback to center if drag started without a captured offset.
    const off = dragOffset ?? { dx: item.width / 2, dy: item.depth / 2 };
    const rawX = pointer.x - off.dx;
    const rawY = pointer.y - off.dy;
    const doSnap = snapEnabled && !event.shiftKey;
    const step = doSnap ? property.gridStepFt : 1;
    const snappedX = clamp(snapToStep(rawX, step), 0, Math.max(0, property.widthFt - item.width));
    const snappedY = clamp(snapToStep(rawY, step), 0, Math.max(0, property.depthFt - item.depth));
    setDragSnapPos({ x: snappedX, y: snappedY, width: item.width, depth: item.depth });
    moveItemSnap(draggingItemId, rawX, rawY, doSnap);
  };

  const renderItemShape = (item: PropertyItem) => {
    const x = item.x * scaleX;
    const y = item.y * scaleY;
    const w = item.width * scaleX;
    const h = item.depth * scaleY;
    const cx = x + w / 2;
    const cy = y + h / 2;
    const color = ITEM_COLORS[item.type] || '#A5B1A9';
    const selected = selectedItemId === item.id;
    const isDragging = draggingItemId === item.id;
    const selStroke = isDragging ? '#FFD700' : selected ? '#6BBF59' : 'rgba(13,43,30,0.7)';
    const selWidth = selected || isDragging ? 3 : 1.5;
    const opacity = isDragging ? 0.6 : (item.type === 'no-go-zone' ? 0.32 : 0.92);
    const dash = item.type === 'no-go-zone' ? '8 5' : undefined;
    const filterRef = isDragging ? 'url(#plb-glow-drag)' : selected ? 'url(#plb-glow-sel)' : 'url(#plb-shadow)';

    // Effective shape: item.shape takes precedence, then type-based default
    const shape: ItemShape = item.shape ?? (
      (item.type === 'tree' || item.type === 'rock') ? 'circle' :
      (item.type === 'pond' || item.type === 'garden') ? 'rounded' :
      'rect'
    );

    const sharedAttrs = { fill: color, opacity, stroke: selStroke, strokeWidth: selWidth, strokeDasharray: dash };

    if (shape === 'circle') {
      return (
        <g filter={filterRef}>
          <ellipse cx={cx} cy={cy} rx={w / 2} ry={h / 2} {...sharedAttrs} />
        </g>
      );
    }

    if (shape === 'rounded') {
      return (
        <g filter={filterRef}>
          <rect x={x} y={y} width={w} height={h} rx={Math.min(w, h) * 0.3} {...sharedAttrs} />
        </g>
      );
    }

    if (shape === 'hexagon') {
      // Flat-top hexagon path scaled to bounding box
      const r = Math.min(w, h) / 2;
      const pts = Array.from({ length: 6 }, (_, i) => {
        const a = (Math.PI / 180) * (60 * i - 30);
        return `${cx + r * Math.cos(a)},${cy + r * Math.sin(a)}`;
      }).join(' ');
      return (
        <g filter={filterRef}>
          <polygon points={pts} {...sharedAttrs} />
          {selected && <rect x={x + 2} y={y + 2} width={w - 4} height={6} rx={4} fill="rgba(255,255,255,0.12)" />}
        </g>
      );
    }

    if (shape === 'octagon') {
      // Stop-sign octagon (flat edges top/bottom/left/right).
      // Outer ring represents wheel channel; inner ring shows living space.
      const r = Math.min(w, h) / 2;
      const pts = Array.from({ length: 8 }, (_, i) => {
        const a = (Math.PI / 180) * (45 * i + 22.5);
        return `${cx + r * Math.cos(a)},${cy + r * Math.sin(a)}`;
      }).join(' ');
      // Inner ring shows ~4 ft inner diameter (wheel channel is outer 3-4")
      const rInner = r * 0.82; // ~4 ft inner / ~5 ft outer ≈ 0.80
      const innerPts = Array.from({ length: 8 }, (_, i) => {
        const a = (Math.PI / 180) * (45 * i + 22.5);
        return `${cx + rInner * Math.cos(a)},${cy + rInner * Math.sin(a)}`;
      }).join(' ');
      return (
        <g filter={filterRef}>
          {/* Outer wheel channel ring */}
          <polygon points={pts} fill={color} opacity={opacity * 0.45} stroke={selStroke} strokeWidth={selWidth} strokeDasharray={dash} />
          {/* Inner living space */}
          <polygon points={innerPts} fill={color} opacity={opacity} stroke="rgba(0,0,0,0.25)" strokeWidth={1} />
          {/* Drive channel label when selected */}
          {selected && (
            <text x={cx} y={cy + rInner + (r - rInner) / 2} textAnchor="middle" fontSize={Math.max(7, r * 0.18)} fill="rgba(255,255,255,0.55)">
              wheel channel
            </text>
          )}
        </g>
      );
    }

    if (shape === 'diamond') {
      const pts = `${cx},${y} ${x + w},${cy} ${cx},${y + h} ${x},${cy}`;
      return (
        <g filter={filterRef}>
          <polygon points={pts} {...sharedAttrs} />
        </g>
      );
    }

    // Default: rect with subtle shadow
    return (
      <g filter={filterRef}>
        <rect x={x + 2} y={y + 3} width={w} height={h} rx={6} fill="rgba(0,0,0,0.3)" />
        <rect x={x} y={y} width={w} height={h} rx={6} {...sharedAttrs} />
        {selected && <rect x={x + 2} y={y + 2} width={w - 4} height={6} rx={4} fill="rgba(255,255,255,0.12)" />}
      </g>
    );
  };

  const routePoints = items
    .filter((item) => item.kind === 'hardware' && item.type !== 'watchtower')
    .map((item) => `${(item.x + item.width / 2) * scaleX},${(item.y + item.depth / 2) * scaleY}`)
    .join(' ');

  // Paint order: water/ground features (pond, garden) at the bottom, other
  // obstacles in the middle, hardware on top. Lets Duck Dock sit on the pond.
  // Selected item floats to the very top so its outline is never clipped.
  const zLayer = (item: PropertyItem) => {
    if (selectedItemId === item.id) return 3;
    if (item.kind === 'hardware') return 2;
    if (item.type === 'pond' || item.type === 'garden') return 0;
    return 1;
  };
  const renderItems = [...items].sort((a, b) => zLayer(a) - zLayer(b));

  return (
    <Box sx={{ p: { xs: 1, sm: 1.5, md: 3 } }}>
      {/* Page Header */}
      <Paper
        elevation={0}
        sx={{
          mb: 3, p: { xs: 2, md: 3 },
          background: 'linear-gradient(135deg, #0D2B1E 0%, #1A3D2B 60%, #163422 100%)',
          border: '1px solid #2A5C3B', borderRadius: 2,
        }}
      >
        <Stack direction={{ xs: 'column', md: 'row' }} justifyContent="space-between" spacing={2} alignItems={{ xs: 'stretch', md: 'center' }}>
          <Box>
            <Stack direction="row" spacing={1.5} alignItems="center" sx={{ mb: 0.5 }}>
              <LayersIcon sx={{ color: '#6BBF59', fontSize: 28 }} />
              <Typography variant="h4" sx={{ color: '#E4E7E5', fontWeight: 700, lineHeight: 1 }}>
                Property Twin
              </Typography>
              <Chip label={property.name} size="small" sx={{ bgcolor: '#4A7C59', color: '#E4E7E5', fontWeight: 600, ml: 1 }} />
              {/* Honest twin mode: demo data is a simulation; without live devices this is a design. */}
              <Chip data-testid="twin-mode" label={isDemoSeeded() ? 'Simulation' : 'Design'} size="small" variant="outlined"
                title={isDemoSeeded() ? 'Demo data from the simulator - nothing here is a live reading.' : 'Your layout. Connect devices to make parts of it live.'}
                sx={{ color: '#C8B882', borderColor: '#C8B882', fontWeight: 700, letterSpacing: 0.5 }} />
            </Stack>
            <Typography variant="body2" sx={{ ml: 0.5, color: '#C8B882' }}>
              The digital representation of your property - every coop, device, robot and zone has an identity here.
            </Typography>
            <Typography variant="body2" color="text.secondary" sx={{ ml: 0.5 }}>
              {property.widthFt} × {property.depthFt} ft · {(property.widthFt * property.depthFt).toLocaleString()} sq ft ·{' '}
              {hardwareCount} products · {items.length - hardwareCount} obstacles
            </Typography>
          </Box>
          <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap" justifyContent={{ xs: 'flex-start', md: 'flex-end' }}>
            <ToggleButtonGroup
              size="small" exclusive value={layoutMode}
              onChange={(_, value) => value && setLayoutMode(value)}
              sx={{ bgcolor: 'rgba(0,31,22,0.8)', border: '1px solid #2A5C3B' }}
            >
              <ToggleButton value="edit" sx={{ px: 2 }}>Edit</ToggleButton>
              <ToggleButton value="simulation" sx={{ px: 2 }}>Simulate</ToggleButton>
            </ToggleButtonGroup>

            <Tooltip title={snapEnabled ? `Snap: ${property.gridStepFt}ft grid (hold Shift to bypass)` : 'Snap off — free positioning'}>
              <ToggleButton
                value="snap" selected={snapEnabled}
                onChange={() => setSnapEnabled((s) => !s)}
                size="small"
                sx={{
                  px: 1.5, border: '1px solid',
                  borderColor: snapEnabled ? '#6BBF59' : '#2A5C3B',
                  color: snapEnabled ? '#6BBF59' : 'text.secondary',
                  '&.Mui-selected': { bgcolor: alpha('#6BBF59', 0.12), color: '#6BBF59' },
                }}
              >
                {snapEnabled ? <GridOnIcon fontSize="small" sx={{ mr: 0.5 }} /> : <GridOffIcon fontSize="small" sx={{ mr: 0.5 }} />}
                {snapEnabled ? `Snap ${property.gridStepFt}ft` : 'Free'}
              </ToggleButton>
            </Tooltip>

            <Tooltip title={showRoamingLayer ? 'Hide Roaming Roost coverage map' : 'Show Roaming Roost stay-out zones'}>
              <ToggleButton
                value="roaming" selected={showRoamingLayer}
                onChange={() => setShowRoamingLayer((v) => !v)}
                size="small"
                sx={{
                  px: 1.5, border: '1px solid',
                  borderColor: showRoamingLayer ? '#E8A020' : '#2A5C3B',
                  color: showRoamingLayer ? '#E8A020' : 'text.secondary',
                  '&.Mui-selected': { bgcolor: alpha('#E8A020', 0.12), color: '#E8A020' },
                }}
              >
                {showRoamingLayer ? <VisibilityIcon fontSize="small" sx={{ mr: 0.5 }} /> : <VisibilityOffIcon fontSize="small" sx={{ mr: 0.5 }} />}
                Roaming Map
              </ToggleButton>
            </Tooltip>

            <Tooltip title={showTerrainLayer ? 'Hide terrain zones and elevation' : 'Show terrain zones and elevation'}>
              <ToggleButton
                value="terrain" selected={showTerrainLayer}
                onChange={() => setShowTerrainLayer((v) => !v)}
                size="small"
                sx={{
                  px: 1.5, border: '1px solid',
                  borderColor: showTerrainLayer ? '#C8B882' : '#2A5C3B',
                  color: showTerrainLayer ? '#C8B882' : 'text.secondary',
                  '&.Mui-selected': { bgcolor: alpha('#C8B882', 0.12), color: '#C8B882' },
                }}
              >
                <TerrainIcon fontSize="small" sx={{ mr: 0.5 }} />
                Terrain
              </ToggleButton>
            </Tooltip>

            <Tooltip title={showPredatorLayer ? 'Hide WatchTower coverage and detections' : 'Show WatchTower coverage and predator detections'}>
              <ToggleButton
                value="predators" selected={showPredatorLayer}
                onChange={() => setShowPredatorLayer((v) => !v)}
                size="small"
                sx={{
                  px: 1.5, border: '1px solid',
                  borderColor: showPredatorLayer ? '#CC3333' : '#2A5C3B',
                  color: showPredatorLayer ? '#CC3333' : 'text.secondary',
                  '&.Mui-selected': { bgcolor: alpha('#CC3333', 0.12), color: '#CC3333' },
                }}
              >
                <SecurityIcon fontSize="small" sx={{ mr: 0.5 }} />
                Predators
              </ToggleButton>
            </Tooltip>

            <Tooltip title={showDetectionsLayer ? 'Hide weeds and sightings found by robots' : 'Show weeds and sightings found by robots (rover weed patrol)'}>
              <ToggleButton
                value="detections" selected={showDetectionsLayer}
                onChange={() => setShowDetectionsLayer((v) => !v)}
                size="small" data-testid="detections-toggle"
                sx={{
                  px: 1.5, border: '1px solid',
                  borderColor: showDetectionsLayer ? '#E8A020' : '#2A5C3B',
                  color: showDetectionsLayer ? '#E8A020' : 'text.secondary',
                  '&.Mui-selected': { bgcolor: alpha('#E8A020', 0.12), color: '#E8A020' },
                }}
              >
                <GrassIcon fontSize="small" sx={{ mr: 0.5 }} />
                Detections
              </ToggleButton>
            </Tooltip>

            <Button
              variant="contained" size="small" startIcon={<AgricultureIcon />}
              onClick={() => openAddDialog('hardware')}
              sx={{ bgcolor: '#4A7C59', '&:hover': { bgcolor: '#5A9069' } }}
            >
              Add Product
            </Button>
            <Button
              variant="contained" size="small" startIcon={<GrassIcon />}
              onClick={openAddGarden}
              sx={{ bgcolor: '#7CB342', '&:hover': { bgcolor: '#8BC34A' } }}
            >
              Add Garden
            </Button>
            <Button
              variant="outlined" size="small" startIcon={<GrassIcon />}
              onClick={() => openAddDialog('obstacle')}
              sx={{ borderColor: '#2A5C3B', color: '#A5B1A9', '&:hover': { borderColor: '#4A7C59', color: '#E4E7E5' } }}
            >
              Add Obstacle
            </Button>
            <RobotZonesDialog layout={{ property, items }} />
          </Stack>
        </Stack>
      </Paper>

      {/* Roaming Layer Legend */}
      {showRoamingLayer && (
        <Paper
          elevation={0}
          sx={{
            mb: 2, px: 2, py: 1,
            bgcolor: alpha('#E8A020', 0.08),
            border: `1px solid ${alpha('#E8A020', 0.35)}`,
            borderRadius: 1,
          }}
        >
          <Stack direction="row" spacing={2.5} alignItems="center" flexWrap="wrap">
            <Typography variant="caption" sx={{ color: '#E8A020', fontWeight: 700, letterSpacing: 0.5 }}>
              ROAMING COVERAGE MAP
            </Typography>
            <Stack direction="row" spacing={0.75} alignItems="center">
              <Box sx={{ width: 14, height: 14, borderRadius: 0.5, bgcolor: 'rgba(107,191,89,0.35)', border: '1px solid rgba(107,191,89,0.6)' }} />
              <Typography variant="caption" color="text.secondary">Allowed roaming area</Typography>
            </Stack>
            <Stack direction="row" spacing={0.75} alignItems="center">
              <Box sx={{ width: 14, height: 14, borderRadius: 0.5, bgcolor: 'rgba(204,51,51,0.35)', border: '1px solid rgba(204,51,51,0.6)' }} />
              <Typography variant="caption" color="text.secondary">Stay-out zone (obstacle / no-go)</Typography>
            </Stack>
            <Stack direction="row" spacing={0.75} alignItems="center">
              <Box sx={{ width: 14, height: 14, borderRadius: 0.5, bgcolor: 'rgba(204,51,51,0.6)', border: '2px solid #CC3333' }} />
              <Typography variant="caption" color="text.secondary">Hard no-go zone</Typography>
            </Stack>
            <Typography variant="caption" color="text.secondary">
              Add "No-Go Zone" obstacles to block areas. Roaming Roost avoids all obstacles automatically.
            </Typography>
          </Stack>
        </Paper>
      )}

      <Grid container spacing={2}>
        {/* SVG Canvas */}
        <Grid item xs={12} lg={8}>
          <Paper elevation={4} sx={{ p: 0, background: '#0A2118', border: '1px solid #1F5C3B', borderRadius: 2, overflow: 'hidden' }}>
            {/* Canvas toolbar */}
            <Stack direction="row" spacing={1} alignItems="center" sx={{ px: 1.5, py: 0.75, bgcolor: '#0D2B1E', borderBottom: '1px solid #1A3D2B' }}>
              <Typography variant="caption" sx={{ color: '#4A7C59', fontFamily: 'monospace', fontWeight: 700, letterSpacing: 1 }}>
                YARD MAP
              </Typography>
              <Divider orientation="vertical" flexItem sx={{ mx: 0.5, borderColor: '#1A3D2B' }} />
              <Typography variant="caption" color="text.secondary" sx={{ fontFamily: 'monospace' }}>
                {property.widthFt}×{property.depthFt} ft · grid {property.gridStepFt} ft
              </Typography>
              <Box sx={{ flex: 1 }} />
              {hoverPos && (
                <Typography variant="caption" sx={{ color: '#C8B882', fontFamily: 'monospace' }}>
                  {hoverPos.x.toFixed(1)}, {hoverPos.y.toFixed(1)} ft
                </Typography>
              )}
              {draggingItemId && dragSnapPos && (
                <Chip
                  label={`→ ${dragSnapPos.x}, ${dragSnapPos.y} ft`}
                  size="small"
                  sx={{ bgcolor: alpha('#FFD700', 0.15), color: '#FFD700', fontFamily: 'monospace', fontSize: '0.7rem', height: 20 }}
                />
              )}
            </Stack>

            <Box sx={{ overflowX: 'auto', WebkitOverflowScrolling: 'touch' }}>
              <svg
                viewBox={`0 0 ${mapWidth} ${mapHeight}`}
                width="100%"
                height={mapHeight}
                role="img"
                aria-label={`${property.name} property layout`}
                className="plb-canvas"
                onPointerMove={handlePointerMove}
                onPointerDown={(event) => {
                  if (!isDrawingPath) return;
                  const p = pointerToFt(event.clientX, event.clientY, event.currentTarget);
                  setDrawnPath([{ x: Math.round(p.x * 10) / 10, y: Math.round(p.y * 10) / 10 }]);
                }}
                onPointerLeave={() => { setHoverPos(null); setDraggingItemId(null); setDragSnapPos(null); setDragOffset(null); }}
                onPointerUp={() => {
                  setDraggingItemId(null); setDragSnapPos(null); setDragOffset(null);
                  if (isDrawingPath) {
                    if (selectedItemId && drawnPath.length > 1) {
                      setItems((current) => current.map((item) =>
                        item.id === selectedItemId ? { ...item, patrolPath: drawnPath } : item));
                    }
                    setIsDrawingPath(false);
                    setDrawnPath([]);
                  }
                }}
              >
                <defs>
                  <radialGradient id="bgGrad" cx="50%" cy="50%" r="70%">
                    <stop offset="0%" stopColor="#123D25" />
                    <stop offset="100%" stopColor="#0A2118" />
                  </radialGradient>
                  {/* Drop shadow for normal items */}
                  <filter id="plb-shadow" x="-10%" y="-10%" width="120%" height="130%">
                    <feDropShadow dx="0" dy="2" stdDeviation="3" floodColor="rgba(0,0,0,0.55)" />
                  </filter>
                  {/* Green glow for selected items */}
                  <filter id="plb-glow-sel" x="-25%" y="-25%" width="150%" height="150%">
                    <feGaussianBlur stdDeviation="4" in="SourceGraphic" result="blur" />
                    <feFlood floodColor="#6BBF59" floodOpacity="0.55" result="color" />
                    <feComposite in="color" in2="blur" operator="in" result="shadow" />
                    <feMerge><feMergeNode in="shadow" /><feMergeNode in="SourceGraphic" /></feMerge>
                  </filter>
                  {/* Gold glow for dragging items */}
                  <filter id="plb-glow-drag" x="-25%" y="-25%" width="150%" height="150%">
                    <feGaussianBlur stdDeviation="4" in="SourceGraphic" result="blur" />
                    <feFlood floodColor="#FFD700" floodOpacity="0.55" result="color" />
                    <feComposite in="color" in2="blur" operator="in" result="shadow" />
                    <feMerge><feMergeNode in="shadow" /><feMergeNode in="SourceGraphic" /></feMerge>
                  </filter>
                  {/* Red hatch pattern for hard no-go zones */}
                  <pattern id="plb-hatch-red" patternUnits="userSpaceOnUse" width="10" height="10" patternTransform="rotate(45)">
                    <line x1="0" y1="0" x2="0" y2="10" stroke="rgba(204,51,51,0.7)" strokeWidth="3" />
                  </pattern>
                  {/* Yellow hatch pattern for soft obstacles */}
                  <pattern id="plb-hatch-warn" patternUnits="userSpaceOnUse" width="10" height="10" patternTransform="rotate(45)">
                    <line x1="0" y1="0" x2="0" y2="10" stroke="rgba(232,160,32,0.5)" strokeWidth="2" />
                  </pattern>
                </defs>

                <rect x={0} y={0} width={mapWidth} height={mapHeight} fill="url(#bgGrad)" />

                {/* Minor grid lines */}
                {Array.from({ length: Math.floor(property.widthFt / property.gridStepFt) + 1 }).map((_, i) => (
                  <line key={`v-${i}`} x1={i * property.gridStepFt * scaleX} y1={0} x2={i * property.gridStepFt * scaleX} y2={mapHeight} stroke="#1A3D2B" strokeWidth={1} />
                ))}
                {Array.from({ length: Math.floor(property.depthFt / property.gridStepFt) + 1 }).map((_, i) => (
                  <line key={`h-${i}`} x1={0} y1={i * property.gridStepFt * scaleY} x2={mapWidth} y2={i * property.gridStepFt * scaleY} stroke="#1A3D2B" strokeWidth={1} />
                ))}

                {/* Major grid lines */}
                {Array.from({ length: Math.floor(property.widthFt / majorStep) + 1 }).map((_, i) => (
                  <line key={`vM-${i}`} x1={i * majorStep * scaleX} y1={0} x2={i * majorStep * scaleX} y2={mapHeight} stroke="#1F5C3B" strokeWidth={1.5} />
                ))}
                {Array.from({ length: Math.floor(property.depthFt / majorStep) + 1 }).map((_, i) => (
                  <line key={`hM-${i}`} x1={0} y1={i * majorStep * scaleY} x2={mapWidth} y2={i * majorStep * scaleY} stroke="#1F5C3B" strokeWidth={1.5} />
                ))}

                {/* Grid intersection dots */}
                {Array.from({ length: Math.floor(property.widthFt / property.gridStepFt) + 1 }).map((_, xi) =>
                  Array.from({ length: Math.floor(property.depthFt / property.gridStepFt) + 1 }).map((_, yi) => (
                    <circle key={`d-${xi}-${yi}`} cx={xi * property.gridStepFt * scaleX} cy={yi * property.gridStepFt * scaleY} r={2} fill="#2A5C3B" />
                  ))
                )}

                {/* Dimension labels along edges */}
                {Array.from({ length: Math.floor(property.widthFt / majorStep) + 1 }).map((_, i) =>
                  i > 0 ? (
                    <text key={`lv-${i}`} x={i * majorStep * scaleX} y={mapHeight - 4} textAnchor="middle" fill="#2A5C3B" fontSize={10} fontFamily="monospace">
                      {i * majorStep}
                    </text>
                  ) : null
                )}
                {Array.from({ length: Math.floor(property.depthFt / majorStep) + 1 }).map((_, i) =>
                  i > 0 ? (
                    <text key={`lh-${i}`} x={6} y={i * majorStep * scaleY} dominantBaseline="middle" fill="#2A5C3B" fontSize={10} fontFamily="monospace">
                      {i * majorStep}
                    </text>
                  ) : null
                )}

                {/* Terrain zones + elevation contours (under the items) */}
                {showTerrainLayer && <TerrainSvgLayer property={property} scaleX={scaleX} scaleY={scaleY} />}
                <BoundarySvgLayer layout={{ property, items }} scaleX={scaleX} scaleY={scaleY} />
                {showPredatorLayer && <WatchTowerSvgLayer items={items} flags={towerFlags} scaleX={scaleX} scaleY={scaleY} />}
                {showDetectionsLayer && <DetectionsSvgLayer flags={roverFlags} rovers={roverMarkers} scaleX={scaleX} scaleY={scaleY} />}

                {/* Border */}
                <rect x={0} y={0} width={mapWidth} height={mapHeight} fill="none" stroke="#2A5C3B" strokeWidth={2} />

                {/* ── Roaming Coverage Layer ── */}
                {showRoamingLayer && (
                  <g>
                    {/* Allowed zone: entire yard tinted green */}
                    <rect x={0} y={0} width={mapWidth} height={mapHeight} fill="rgba(107,191,89,0.10)" />
                    {/* Stay-out zones: obstacles */}
                    {items
                      .filter((item) => item.kind === 'obstacle' && ROAMING_BLOCKED_TYPES.has(item.type))
                      .map((item) => {
                        const bx = item.x * scaleX;
                        const by = item.y * scaleY;
                        const bw = item.width * scaleX;
                        const bh = item.depth * scaleY;
                        const isHardNoGo = item.type === 'no-go-zone';
                        return (
                          <g key={`roam-${item.id}`}>
                            {/* Solid overlay */}
                            <rect x={bx} y={by} width={bw} height={bh} rx={isHardNoGo ? 8 : 4}
                              fill={isHardNoGo ? 'rgba(204,51,51,0.45)' : 'rgba(204,51,51,0.25)'}
                              stroke={isHardNoGo ? '#CC3333' : 'rgba(204,51,51,0.5)'}
                              strokeWidth={isHardNoGo ? 2.5 : 1.5}
                              strokeDasharray={isHardNoGo ? '6 3' : undefined}
                            />
                            {/* Hatch fill */}
                            <rect x={bx} y={by} width={bw} height={bh} rx={isHardNoGo ? 8 : 4}
                              fill={`url(#${isHardNoGo ? 'plb-hatch-red' : 'plb-hatch-warn'})`}
                              opacity={0.6}
                            />
                            {/* Label */}
                            <text
                              x={bx + bw / 2} y={by + bh / 2}
                              textAnchor="middle" dominantBaseline="middle"
                              fill={isHardNoGo ? '#FF6666' : '#E8A020'}
                              fontSize={10} fontFamily="monospace" fontWeight={700}
                            >
                              {isHardNoGo ? '⛔ NO-GO' : '⚠ AVOID'}
                            </text>
                          </g>
                        );
                      })}
                    {/* Hardware items (coops, watchtower) also block roaming */}
                    {items
                      .filter((item) => item.kind === 'hardware' && item.type !== 'roaming-roost')
                      .map((item) => {
                        const bx = item.x * scaleX;
                        const by = item.y * scaleY;
                        const bw = item.width * scaleX;
                        const bh = item.depth * scaleY;
                        return (
                          <rect key={`roam-hw-${item.id}`}
                            x={bx} y={by} width={bw} height={bh} rx={6}
                            fill="rgba(200,184,130,0.15)"
                            stroke="rgba(200,184,130,0.4)"
                            strokeWidth={1.5} strokeDasharray="4 3"
                          />
                        );
                      })}
                  </g>
                )}

                {/* Simulation route */}
                {layoutMode === 'simulation' && routePoints && (
                  <>
                    <polyline points={routePoints} fill="none" stroke="#1A3D2B" strokeWidth={8} />
                    <polyline points={routePoints} fill="none" stroke="#8DD47A" strokeWidth={3} strokeDasharray="14 8" opacity={0.9} />
                  </>
                )}

                {/* Saved patrol path for the selected mobile robot, when not actively (re)drawing */}
                {!isDrawingPath && selectedItem && MOBILE_ROBOT_TYPES.has(selectedItem.type as HardwareType) && selectedItem.patrolPath && selectedItem.patrolPath.length > 1 && (
                  <polyline
                    points={selectedItem.patrolPath.map((p) => `${p.x * scaleX},${p.y * scaleY}`).join(' ')}
                    fill="none" stroke="#E8A020" strokeWidth={3} strokeDasharray="10 6" opacity={0.85}
                  />
                )}

                {/* Draw-to-patrol: live feedback while the pointer is down authoring a path */}
                {isDrawingPath && drawnPath.length > 1 && (
                  <polyline
                    points={drawnPath.map((p) => `${p.x * scaleX},${p.y * scaleY}`).join(' ')}
                    fill="none" stroke="#FFD700" strokeWidth={4} strokeLinecap="round" strokeLinejoin="round"
                  />
                )}

                {/* Snap crosshair + preview rect */}
                {dragSnapPos && draggingItemId && (
                  <>
                    <line x1={dragSnapPos.x * scaleX} y1={0} x2={dragSnapPos.x * scaleX} y2={mapHeight} stroke="#FFD700" strokeWidth={1} strokeDasharray="5 5" opacity={0.45} />
                    <line x1={0} y1={dragSnapPos.y * scaleY} x2={mapWidth} y2={dragSnapPos.y * scaleY} stroke="#FFD700" strokeWidth={1} strokeDasharray="5 5" opacity={0.45} />
                    <rect
                      x={dragSnapPos.x * scaleX} y={dragSnapPos.y * scaleY}
                      width={dragSnapPos.width * scaleX} height={dragSnapPos.depth * scaleY}
                      fill="rgba(255,215,0,0.08)" stroke="#FFD700"
                      strokeWidth={2} strokeDasharray="8 4" opacity={0.85} rx={4}
                    />
                    <circle cx={dragSnapPos.x * scaleX} cy={dragSnapPos.y * scaleY} r={5} fill="#FFD700" opacity={0.7} />
                    <text
                      x={dragSnapPos.x * scaleX + 8} y={dragSnapPos.y * scaleY - 6}
                      fill="#FFD700" fontSize={11} fontFamily="monospace" fontWeight={700}
                    >
                      {dragSnapPos.x}, {dragSnapPos.y} ft
                    </text>
                  </>
                )}

                {/* Items — painted back-to-front by z-layer so hardware (e.g. Duck
                    Dock) overlays water features (pond) instead of being hidden under
                    them. Stable sort preserves insertion order within a layer. */}
                {renderItems.map((item) => (
                  <g
                    key={item.id}
                    data-testid={`map-item-${item.id}`}
                    data-selected={selectedItemId === item.id ? 'true' : 'false'}
                    className={layoutMode === 'edit' ? (draggingItemId === item.id ? 'plb-item-grabbing' : 'plb-item-grab') : 'plb-item-pointer'}
                    onPointerDown={(event) => {
                      event.preventDefault();
                      setSelectedItemId(item.id);
                      if (layoutMode === 'edit') {
                        const svg = (event.currentTarget as SVGGElement).ownerSVGElement;
                        if (svg) {
                          const p = pointerToFt(event.clientX, event.clientY, svg);
                          setDragOffset({ dx: p.x - item.x, dy: p.y - item.y });
                        } else {
                          setDragOffset({ dx: item.width / 2, dy: item.depth / 2 });
                        }
                        setDraggingItemId(item.id);
                      }
                    }}
                    onDoubleClick={() => openEditDialog(item)}
                  >
                    {renderItemShape(item)}
                    {/* Label pill */}
                    {(() => {
                      const label = item.name;
                      const subLabel = item.kind === 'hardware' ? (item.deviceId ?? null) : null;
                      const pillW = Math.max(label.length * 7.6 + 16, subLabel ? subLabel.length * 6.2 + 12 : 0);
                      const pillH = subLabel ? 28 : 17;
                      const cx2 = (item.x + item.width / 2) * scaleX;
                      const cy2 = (item.y + item.depth / 2) * scaleY;
                      return (
                        <>
                          <rect x={cx2 - pillW / 2} y={cy2 - pillH / 2}
                            width={pillW} height={pillH} rx={8}
                            fill="rgba(0,0,0,0.62)" pointerEvents="none" />
                          <text x={cx2} y={cy2 - (subLabel ? 6 : 0)}
                            textAnchor="middle" dominantBaseline="middle"
                            fill="#F0EDE4" fontSize={12} fontWeight={700}
                            fontFamily="system-ui, sans-serif" pointerEvents="none">
                            {label}
                          </text>
                          {subLabel && (
                            <text x={cx2} y={cy2 + 9}
                              textAnchor="middle" dominantBaseline="middle"
                              fill="#6BBF59" fontSize={9} fontFamily="monospace" pointerEvents="none">
                              {subLabel}
                            </text>
                          )}
                        </>
                      );
                    })()}
                    {/* Size label */}
                    <text
                      x={(item.x + item.width) * scaleX - 3}
                      y={(item.y + item.depth) * scaleY - 3}
                      textAnchor="end" fill="rgba(255,255,255,0.4)"
                      fontSize={9} fontFamily="monospace" pointerEvents="none"
                    >
                      {item.width}×{item.depth}
                    </text>
                  </g>
                ))}
              </svg>
            </Box>

            {/* Canvas legend */}
            <Stack direction="row" spacing={2} sx={{ px: 1.5, py: 0.75, bgcolor: '#0D2B1E', borderTop: '1px solid #1A3D2B' }} flexWrap="wrap">
              <Typography variant="caption" color="text.secondary">
                Drag to move · Double-click to edit · Arrow keys to nudge
              </Typography>
              <Typography variant="caption" sx={{ color: alpha('#FFD700', 0.7) }}>
                Hold Shift to bypass snap
              </Typography>
            </Stack>
          </Paper>
        </Grid>

        {/* Sidebar */}
        <Grid item xs={12} lg={4}>
          <Stack spacing={2}>
            {/* Property Config */}
            <Paper elevation={3} sx={{ p: 2, border: '1px solid #1A3D2B' }}>
              <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 2 }}>
                <Box sx={{ width: 4, height: 20, bgcolor: '#4A7C59', borderRadius: 1, flexShrink: 0 }} />
                <Typography variant="h6" sx={{ fontWeight: 700 }}>Property</Typography>
              </Stack>
              <TextField
                label="Property Name"
                value={property.name}
                onChange={(event) => updateProperty({ name: event.target.value })}
                fullWidth size="small" sx={{ mb: 1.5 }}
              />
              <Grid container spacing={1}>
                <Grid item xs={4}>
                  <TextField label="Width ft" type="number" value={property.widthFt}
                    onChange={(event) => updateProperty({ widthFt: parseInt(event.target.value, 10) || 20 })}
                    fullWidth size="small" inputProps={{ min: 20 }} />
                </Grid>
                <Grid item xs={4}>
                  <TextField label="Depth ft" type="number" value={property.depthFt}
                    onChange={(event) => updateProperty({ depthFt: parseInt(event.target.value, 10) || 20 })}
                    fullWidth size="small" inputProps={{ min: 20 }} />
                </Grid>
                <Grid item xs={4}>
                  <TextField label="Grid ft" type="number" value={property.gridStepFt}
                    onChange={(event) => updateProperty({ gridStepFt: parseInt(event.target.value, 10) || 1 })}
                    fullWidth size="small" inputProps={{ min: 1 }} />
                </Grid>
              </Grid>
              <Stack direction="row" spacing={1} sx={{ mt: 1.5 }} flexWrap="wrap">
                <Chip label={`${(property.widthFt * property.depthFt).toLocaleString()} sq ft`} size="small" sx={{ bgcolor: '#1A3D2B', color: '#A5B1A9', fontSize: '0.7rem' }} />
                <Chip label={`${items.length} items`} size="small" sx={{ bgcolor: '#1A3D2B', color: '#A5B1A9', fontSize: '0.7rem' }} />
              </Stack>
              <Box sx={{ mt: 1.5 }}>
                <Typography variant="caption" sx={{ color: '#8A7D55', display: 'block', mb: 0.5 }}>Snap presets</Typography>
                <Stack direction="row" spacing={0.5} flexWrap="wrap">
                  {[0.5, 1, 2, 5, 10].map((step) => (
                    <Chip
                      key={step}
                      label={`${step} ft`}
                      size="small"
                      clickable
                      onClick={() => updateProperty({ gridStepFt: step })}
                      sx={{
                        fontSize: '0.65rem',
                        bgcolor: property.gridStepFt === step ? '#4A7C59' : '#1A3D2B',
                        color: property.gridStepFt === step ? '#F0EDE4' : '#A5B1A9',
                        border: property.gridStepFt === step ? '1px solid #6BBF59' : '1px solid transparent',
                      }}
                    />
                  ))}
                </Stack>
              </Box>
            </Paper>

            <TerrainEditorPanel property={property} onChange={(updates) => setProperty((p) => ({ ...p, ...updates }))} />

            <BoundaryPanel layout={{ property, items }} onChange={(next) => { setProperty(next.property); setItems(next.items); }} />

            {selectedItem && <TwinInspector item={selectedItem} />}

            {/* Selected Item Panel */}
            {selectedItem && (
              <Paper
                elevation={3}
                sx={{
                  p: 2,
                  border: `1px solid ${draggingItemId === selectedItem.id ? '#FFD700' : '#6BBF59'}`,
                  background: 'linear-gradient(135deg, #0D2B1E 0%, #091D14 100%)',
                  transition: 'border-color 0.2s',
                }}
              >
                <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 1.5 }}>
                  <Box sx={{ width: 14, height: 14, borderRadius: '50%', bgcolor: ITEM_COLORS[selectedItem.type] || '#A5B1A9', flexShrink: 0, border: '2px solid rgba(255,255,255,0.2)' }} />
                  <Typography variant="h6" sx={{ fontWeight: 700, flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {selectedItem.name}
                  </Typography>
                  <Chip
                    label={selectedItem.kind} size="small"
                    sx={{
                      bgcolor: selectedItem.kind === 'hardware' ? alpha('#6BBF59', 0.2) : alpha('#8A7D55', 0.2),
                      color: selectedItem.kind === 'hardware' ? '#6BBF59' : '#C8B882',
                      fontSize: '0.65rem',
                    }}
                  />
                </Stack>

                <Typography variant="caption" color="text.secondary" sx={{ fontFamily: 'monospace', display: 'block', mb: 1 }}>
                  {TYPE_LABELS[selectedItem.type] || selectedItem.type}
                </Typography>

                {/* Coordinate readout */}
                <Box sx={{ bgcolor: '#061510', border: '1px solid #1A3D2B', borderRadius: 1, p: 1, mb: 1.5, fontFamily: 'monospace' }}>
                  <Stack direction="row" spacing={2} flexWrap="wrap">
                    <Box>
                      <Typography variant="caption" color="text.secondary" sx={{ display: 'block', fontSize: '0.65rem' }}>X (ft)</Typography>
                      <Typography variant="body2" sx={{ color: '#C8B882', fontFamily: 'monospace', fontWeight: 700 }}>{selectedItem.x}</Typography>
                    </Box>
                    <Box>
                      <Typography variant="caption" color="text.secondary" sx={{ display: 'block', fontSize: '0.65rem' }}>Y (ft)</Typography>
                      <Typography variant="body2" sx={{ color: '#C8B882', fontFamily: 'monospace', fontWeight: 700 }}>{selectedItem.y}</Typography>
                    </Box>
                    <Box>
                      <Typography variant="caption" color="text.secondary" sx={{ display: 'block', fontSize: '0.65rem' }}>Size</Typography>
                      <Typography variant="body2" sx={{ color: '#A5B1A9', fontFamily: 'monospace' }}>{selectedItem.width}×{selectedItem.depth} ft</Typography>
                    </Box>
                    <Box>
                      <Typography variant="caption" color="text.secondary" sx={{ display: 'block', fontSize: '0.65rem' }}>Shape</Typography>
                      <Typography variant="body2" sx={{ color: '#6BBF59', fontFamily: 'monospace' }}>{SHAPE_LABELS[selectedItem.shape ?? 'rect']}</Typography>
                    </Box>
                  </Stack>
                </Box>

                {/* Arrow nudge grid */}
                <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 0.5, width: 120, mx: 'auto', mb: 1.5 }}>
                  <Box />
                  <Tooltip title={`Up ${property.gridStepFt}ft (↑)`}>
                    <IconButton size="small" onClick={() => nudgeItem(selectedItem.id, selectedItem.x, selectedItem.y - property.gridStepFt)} sx={{ bgcolor: '#1A3D2B', '&:hover': { bgcolor: '#2A5C3B' } }}>
                      <ArrowUpIcon fontSize="small" />
                    </IconButton>
                  </Tooltip>
                  <Box />
                  <Tooltip title={`Left ${property.gridStepFt}ft (←)`}>
                    <IconButton size="small" onClick={() => nudgeItem(selectedItem.id, selectedItem.x - property.gridStepFt, selectedItem.y)} sx={{ bgcolor: '#1A3D2B', '&:hover': { bgcolor: '#2A5C3B' } }}>
                      <ArrowLeftIcon fontSize="small" />
                    </IconButton>
                  </Tooltip>
                  <Box sx={{ bgcolor: '#1A3D2B', borderRadius: 1, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <Typography variant="caption" sx={{ color: '#4A7C59', fontFamily: 'monospace', fontSize: '0.6rem' }}>{property.gridStepFt}ft</Typography>
                  </Box>
                  <Tooltip title={`Right ${property.gridStepFt}ft (→)`}>
                    <IconButton size="small" onClick={() => nudgeItem(selectedItem.id, selectedItem.x + property.gridStepFt, selectedItem.y)} sx={{ bgcolor: '#1A3D2B', '&:hover': { bgcolor: '#2A5C3B' } }}>
                      <ArrowRightIcon fontSize="small" />
                    </IconButton>
                  </Tooltip>
                  <Box />
                  <Tooltip title={`Down ${property.gridStepFt}ft (↓)`}>
                    <IconButton size="small" onClick={() => nudgeItem(selectedItem.id, selectedItem.x, selectedItem.y + property.gridStepFt)} sx={{ bgcolor: '#1A3D2B', '&:hover': { bgcolor: '#2A5C3B' } }}>
                      <ArrowDownIcon fontSize="small" />
                    </IconButton>
                  </Tooltip>
                  <Box />
                </Box>

                <Divider sx={{ borderColor: '#1A3D2B', mb: 1.5 }} />
                <Stack direction="row" spacing={1} justifyContent="space-between">
                  <Button size="small" variant="outlined" startIcon={<EditIcon fontSize="small" />} onClick={() => openEditDialog(selectedItem)} sx={{ flex: 1, borderColor: '#2A5C3B', color: '#A5B1A9' }}>
                    Edit
                  </Button>
                  <Button size="small" variant="outlined" color="error" startIcon={<DeleteIcon fontSize="small" />} onClick={() => deleteItem(selectedItem.id)} sx={{ flex: 1 }}>
                    Remove
                  </Button>
                </Stack>

                {layoutMode === 'simulation' && MOBILE_ROBOT_TYPES.has(selectedItem.type as HardwareType) && (
                  <>
                    <Typography variant="caption" sx={{ color: '#A5B1A9', display: 'block', mt: 1 }}>
                      🖊️ Draw where it should drive, then ▶ press play to watch it go.
                    </Typography>
                    <Stack direction="row" spacing={1} sx={{ mt: 0.5 }}>
                    <Button
                      size="small" fullWidth startIcon={<GestureIcon fontSize="small" />}
                      variant={isDrawingPath ? 'contained' : 'outlined'}
                      onClick={() => { setIsDrawingPath((v) => !v); setDrawnPath([]); }}
                      sx={isDrawingPath
                        ? { bgcolor: '#E8A020', color: '#0A2118' }
                        : { borderColor: '#2A5C3B', color: '#A5B1A9' }}
                    >
                      {isDrawingPath ? 'Drag on map…' : 'Draw Path'}
                    </Button>
                    {(() => {
                      const hasRoute = !!selectedItem.patrolPath && selectedItem.patrolPath.length > 1;
                      const isSimulating = simulatingIds.has(selectedItem.id);
                      const toggle = () => {
                        const next = !isSimulating;
                        setPatrolSimActive(selectedItem.id, next);
                        setSimulatingIds((prev) => {
                          const copy = new Set(prev);
                          if (next) copy.add(selectedItem.id); else copy.delete(selectedItem.id);
                          return copy;
                        });
                      };
                      const button = (
                        <Button
                          size="small" variant="contained" fullWidth
                          startIcon={isSimulating ? <StopIcon /> : <PlayArrowIcon />}
                          disabled={!hasRoute}
                          onClick={toggle}
                          sx={{ bgcolor: isSimulating ? '#E8A020' : '#4A7C59', color: isSimulating ? '#0A2118' : undefined }}
                        >
                          {isSimulating ? 'Stop Route' : 'Simulate Route'}
                        </Button>
                      );
                      return hasRoute ? button : (
                        <Tooltip title="Draw a path first, then simulate it">
                          <span style={{ flex: 1, display: 'flex' }}>{button}</span>
                        </Tooltip>
                      );
                    })()}
                    </Stack>
                  </>
                )}
              </Paper>
            )}

            {/* FarmBot bridge — control handed off to FarmBot's own web app (we do not
                reimplement FarmBot, and do not embed their CC-BY-NC logo). */}
            {selectedItem && isGardenItem(selectedItem) && (
              <FarmBotBridgePanel key={selectedItem.id} item={selectedItem} />
            )}

            {/* Items List */}
            <Paper elevation={3} sx={{ p: 2, border: '1px solid #1A3D2B' }}>
              <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 1.5 }}>
                <Box sx={{ width: 4, height: 20, bgcolor: '#C8B882', borderRadius: 1, flexShrink: 0 }} />
                <Typography variant="h6" sx={{ fontWeight: 700, flex: 1 }}>Items</Typography>
                <Badge badgeContent={items.length} color="primary" sx={{ '& .MuiBadge-badge': { bgcolor: '#4A7C59' } }}>
                  <Box sx={{ width: 16 }} />
                </Badge>
              </Stack>
              <Stack spacing={0.75}>
                {items.map((item) => (
                  <Box
                    key={item.id}
                    sx={{
                      p: 1, borderRadius: 1.5,
                      bgcolor: selectedItemId === item.id ? alpha('#6BBF59', 0.1) : 'rgba(0,31,22,0.6)',
                      border: '1px solid',
                      borderColor: selectedItemId === item.id ? '#4A7C59' : 'transparent',
                      cursor: 'pointer', transition: 'all 0.15s',
                      '&:hover': { bgcolor: alpha('#4A7C59', 0.08), borderColor: '#2A5C3B' },
                    }}
                    onClick={() => setSelectedItemId(item.id, 'list')}
                  >
                    <Stack direction="row" spacing={1} alignItems="center">
                      <Box sx={{ width: 10, height: 10, borderRadius: '50%', bgcolor: ITEM_COLORS[item.type] || '#A5B1A9', flexShrink: 0 }} />
                      <Box sx={{ flex: 1, minWidth: 0 }}>
                        <Typography variant="body2" sx={{ color: '#E4E7E5', fontWeight: 600, lineHeight: 1.3 }}>
                          {item.name}
                        </Typography>
                        <Typography variant="caption" color="text.secondary" sx={{ fontFamily: 'monospace', fontSize: '0.65rem' }}>
                          ({item.x}, {item.y}) · {item.width}×{item.depth} ft
                        </Typography>
                      </Box>
                      <Stack direction="row" spacing={0.25}>
                        <Tooltip title="Edit">
                          <IconButton size="small" onClick={(e) => { e.stopPropagation(); openEditDialog(item); }} sx={{ p: 0.25 }}>
                            <EditIcon sx={{ fontSize: 14 }} />
                          </IconButton>
                        </Tooltip>
                        <Tooltip title="Delete">
                          <IconButton size="small" color="error" onClick={(e) => { e.stopPropagation(); deleteItem(item.id); }} sx={{ p: 0.25 }}>
                            <DeleteIcon sx={{ fontSize: 14 }} />
                          </IconButton>
                        </Tooltip>
                      </Stack>
                    </Stack>
                  </Box>
                ))}
                {items.length === 0 && (
                  <Typography variant="body2" color="text.secondary" sx={{ textAlign: 'center', py: 2 }}>
                    No items. Add a product or obstacle.
                  </Typography>
                )}
              </Stack>
            </Paper>
          </Stack>
        </Grid>
      </Grid>

      {/* 3D Viewport — live preview of property layout, synced via PROPERTY_LAYOUT_EVENT */}
      <Box sx={{ mt: 2 }}>
        <Stack direction="row" spacing={1.5} alignItems="center" sx={{ mb: 1 }}>
          <Box sx={{ width: 4, height: 20, bgcolor: '#4A7C59', borderRadius: 1, flexShrink: 0 }} />
          <Typography variant="subtitle1" sx={{ color: '#C8B882', fontWeight: 700, letterSpacing: 0.5 }}>
            3D Property View
          </Typography>
          <Typography variant="caption" sx={{ color: '#4A7C59' }}>
            Updates live as you edit the yard map above
          </Typography>
        </Stack>
        <Viewport3D
          title={`${items.length} items`}
          initialWorkspaceMode="products"
          height={{ xs: 'min(55dvh, 400px)', sm: 'min(62dvh, 480px)', lg: 520 }}
        />
      </Box>

      {/* Add / Edit Dialog */}
      <Dialog
        open={dialogOpen}
        onClose={() => setDialogOpen(false)}
        maxWidth="sm" fullWidth
        PaperProps={{ sx: { background: 'linear-gradient(135deg, #0D2B1E 0%, #091D14 100%)', border: '1px solid #2A5C3B' } }}
      >
        <DialogTitle sx={{ pb: 1 }}>
          <Stack direction="row" spacing={1.5} alignItems="center">
            {editingItem && (
              <Box sx={{ width: 14, height: 14, borderRadius: '50%', bgcolor: ITEM_COLORS[editingItem.type] || '#A5B1A9', flexShrink: 0 }} />
            )}
            <Typography variant="h6" sx={{ fontWeight: 700 }}>
              {items.some((item) => item.id === editingItem?.id) ? 'Edit Item' : 'Add Item'}
            </Typography>
          </Stack>
        </DialogTitle>
        <DialogContent sx={{ pt: 1 }}>
          {editingItem && (
            <Grid container spacing={2} sx={{ mt: 0 }}>
              <Grid item xs={12}>
                <TextField
                  label="Name"
                  value={editingItem.name}
                  onChange={(event) => setEditingItem({ ...editingItem, name: event.target.value })}
                  fullWidth autoFocus
                />
              </Grid>
              <Grid item xs={12} sm={6}>
                <TextField
                  select label="Kind" value={editingItem.kind}
                  onChange={(event) => {
                    const nextKind = event.target.value as PropertyItemKind;
                    const nextType: HardwareType | ObstacleType = nextKind === 'hardware' ? 'chicken-tender' : 'tree';
                    const dims = nextKind === 'hardware' ? PRODUCT_DIMENSIONS['chicken-tender'] : { width: 8, depth: 8, shape: 'circle' as ItemShape };
                    setEditingItem({ ...editingItem, kind: nextKind, type: nextType, shape: dims.shape, width: dims.width, depth: dims.depth });
                  }}
                  fullWidth
                >
                  <MenuItem value="hardware">Hardware / Product</MenuItem>
                  <MenuItem value="obstacle">Obstacle / Feature</MenuItem>
                </TextField>
              </Grid>
              <Grid item xs={12} sm={6}>
                <TextField
                  select label="Type" value={editingItem.type}
                  onChange={(event) => {
                    const nextType = event.target.value as HardwareType | ObstacleType;
                    const hwDims = editingItem.kind === 'hardware' && nextType in PRODUCT_DIMENSIONS
                      ? PRODUCT_DIMENSIONS[nextType as HardwareType]
                      : null;
                    const obShape = OBSTACLE_DEFAULT_SHAPES[nextType as ObstacleType];
                    const dims = hwDims ?? { width: editingItem.width, depth: editingItem.depth, shape: obShape ?? editingItem.shape };
                    const defaultName = TYPE_LABELS[nextType] || nextType;
                    setEditingItem({ ...editingItem, type: nextType, shape: dims.shape ?? editingItem.shape, width: dims.width, depth: dims.depth, name: defaultName });
                  }}
                  fullWidth
                >
                  {(editingItem.kind === 'hardware' ? HARDWARE_TYPES : OBSTACLE_TYPES).map((type) => (
                    <MenuItem key={type} value={type}>
                      <Stack direction="row" spacing={1} alignItems="center">
                        <Box sx={{ width: 10, height: 10, borderRadius: '50%', bgcolor: ITEM_COLORS[type] || '#A5B1A9', flexShrink: 0 }} />
                        <span>{TYPE_LABELS[type] || type}</span>
                      </Stack>
                    </MenuItem>
                  ))}
                </TextField>
              </Grid>

              {/* Shape selector */}
              <Grid item xs={12}>
                <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mb: 0.75 }}>
                  Shape
                </Typography>
                <Stack direction="row" spacing={0.75} flexWrap="wrap">
                  {ALL_SHAPES.map((s) => {
                    const active = (editingItem.shape ?? 'rect') === s;
                    return (
                      <Chip
                        key={s}
                        label={SHAPE_LABELS[s]}
                        size="small"
                        clickable
                        onClick={() => setEditingItem({ ...editingItem, shape: s })}
                        sx={{
                          fontSize: '0.7rem',
                          bgcolor: active ? '#4A7C59' : '#1A3D2B',
                          color: active ? '#F0EDE4' : '#A5B1A9',
                          border: active ? '1px solid #6BBF59' : '1px solid transparent',
                          '&:hover': { bgcolor: '#2A5C3B' },
                        }}
                      />
                    );
                  })}
                </Stack>
              </Grid>

              <Grid item xs={12}>
                <Stack direction="row" alignItems="center" justifyContent="space-between" sx={{ mb: 1 }}>
                  <Typography variant="caption" color="text.secondary">
                    Position & Size (feet)
                  </Typography>
                  {editingItem.kind === 'hardware' && editingItem.type in PRODUCT_DIMENSIONS && (
                    <Chip
                      label={`Use spec: ${PRODUCT_DIMENSIONS[editingItem.type as HardwareType].width}×${PRODUCT_DIMENSIONS[editingItem.type as HardwareType].depth} ft`}
                      size="small" clickable
                      onClick={() => {
                        const dims = PRODUCT_DIMENSIONS[editingItem.type as HardwareType];
                        setEditingItem({ ...editingItem, width: dims.width, depth: dims.depth });
                      }}
                      sx={{ fontSize: '0.65rem', bgcolor: '#1A3D2B', color: '#6BBF59', border: '1px solid #4A7C59' }}
                    />
                  )}
                </Stack>
                <Grid container spacing={1.5}>
                  {(['x', 'y', 'width', 'depth'] as const).map((field) => (
                    <Grid item xs={6} sm={3} key={field}>
                      <TextField
                        label={field === 'x' ? 'X' : field === 'y' ? 'Y' : field === 'width' ? 'Width' : 'Depth'}
                        type="number" value={editingItem[field]}
                        onChange={(event) => setEditingItem({ ...editingItem, [field]: parseInt(event.target.value, 10) || 0 })}
                        fullWidth size="small"
                        InputProps={{ endAdornment: <Typography variant="caption" color="text.secondary">ft</Typography> }}
                      />
                    </Grid>
                  ))}
                </Grid>
              </Grid>
              {editingItem.kind === 'obstacle' && editingItem.type === 'no-go-zone' && (
                <Grid item xs={12}>
                  <Box sx={{ bgcolor: alpha('#CC3333', 0.1), border: `1px solid ${alpha('#CC3333', 0.3)}`, borderRadius: 1, p: 1.5 }}>
                    <Typography variant="caption" sx={{ color: '#EF5350', fontWeight: 600 }}>
                      ⛔ No-Go Zone — Roaming Roost will not enter this area
                    </Typography>
                  </Box>
                </Grid>
              )}

              {/* Attach a GLB to any hardware item, labelled by type: gardens import a
                  whole scene (e.g. a FarmBot "Genesis" world), Roaming Roost attaches its
                  robot body, everything else its device model. Same upload -> modelUrl ->
                  Viewport3D GLTFLoader path. FIX(2026-09-27): the file is saved to
                  IndexedDB (modelStore) - the old blob: URL was lost on every reload -
                  and every hardware type can attach a model, not just gardens/Roost. */}
              {editingItem.kind === 'hardware' && (() => {
                const copy = modelAttachCopy(editingItem.type, TYPE_LABELS[editingItem.type] || editingItem.type);
                return (
                  <Grid item xs={12}>
                    <Box sx={{ bgcolor: alpha('#7CB342', 0.08), border: `1px solid ${alpha('#7CB342', 0.35)}`, borderRadius: 1, p: 1.5 }}>
                      <Typography variant="caption" sx={{ color: '#9CCC65', fontWeight: 700, display: 'block', mb: 0.75 }}>
                        {copy.title}
                      </Typography>
                      <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap">
                        <Button component="label" size="small" variant="outlined"
                          sx={{ borderColor: '#4A7C59', color: '#9CCC65' }}>
                          {editingItem.modelUrl ? 'Replace model' : 'Choose .glb'}
                          <input hidden type="file" accept=".glb,model/gltf-binary"
                            onChange={async (e) => {
                              const input = e.currentTarget;
                              const file = input.files?.[0];
                              input.value = ''; // allow re-choosing the same file
                              if (!file) return;
                              if (!/\.glb$/i.test(file.name)) { alert('GLB only. Export your model as glTF Binary (.glb).'); return; }
                              if (file.size > MAX_MODEL_BYTES && !confirm(`${(file.size / 1048576).toFixed(0)} MB is a large model and may be slow on phones. Attach anyway?`)) return;
                              let ref: string;
                              try {
                                ref = await saveModelFile(file);
                              } catch {
                                alert('This browser could not save the model (private mode or storage full). It will show until you reload.');
                                ref = URL.createObjectURL(file);
                              }
                              setEditingItem((cur) => cur ? { ...cur, modelUrl: ref, name: cur.name || file.name.replace(/\.glb$/i, '') } : cur);
                            }} />
                        </Button>
                        {editingItem.modelUrl && (
                          <Chip label={editingItem.modelUrl.startsWith('https://huggingface.co/') ? 'Hugging Face model' : 'Model attached'}
                            size="small" onDelete={() => setEditingItem((cur) => cur ? { ...cur, modelUrl: undefined } : cur)}
                            sx={{ bgcolor: alpha('#7CB342', 0.18), color: '#9CCC65' }} />
                        )}
                      </Stack>
                      {/* Or link a robot model hosted on the Hugging Face Hub. */}
                      <Stack direction="row" spacing={1} alignItems="flex-start" sx={{ mt: 1 }}>
                        <TextField size="small" fullWidth placeholder="🤗 Hugging Face: owner/repo/model.glb or file link"
                          value={hfModelInput} onChange={(e) => { setHfModelInput(e.target.value); setHfModelError(null); }}
                          error={!!hfModelError} helperText={hfModelError || undefined}
                          inputProps={{ 'aria-label': 'Hugging Face model' }} />
                        <Button size="small" variant="outlined" sx={{ borderColor: '#4A7C59', color: '#9CCC65', whiteSpace: 'nowrap', mt: '4px' }}
                          onClick={() => {
                            try {
                              const ref = hfModelUrl(hfModelInput);
                              setEditingItem((cur) => cur ? { ...cur, modelUrl: ref.url, name: cur.name || ref.path.split('/').pop()!.replace(/\.(glb|gltf)$/i, '') } : cur);
                              setHfModelInput('');
                            } catch (err) {
                              setHfModelError(err instanceof Error ? err.message : String(err));
                            }
                          }}>
                          Link
                        </Button>
                      </Stack>
                      <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.75 }}>
                        No model = {copy.fallback} is shown. Draco/Meshopt-compressed GLBs are supported. Convert OBJ/FBX/USD to GLB first (Blender → Export → glTF Binary).
                      </Typography>
                    </Box>
                  </Grid>
                );
              })()}
            </Grid>
          )}
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={() => setDialogOpen(false)} sx={{ color: 'text.secondary' }}>Cancel</Button>
          <Button onClick={saveItem} variant="contained" sx={{ bgcolor: '#4A7C59', '&:hover': { bgcolor: '#5A9069' } }}>
            Save
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
