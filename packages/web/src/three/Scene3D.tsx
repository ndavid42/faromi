import { Canvas, type ThreeEvent, useFrame, useThree } from '@react-three/fiber';
import { type MutableRefObject, type ReactNode, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { reportError } from '../errors';
import type { Color, Meld, PlayerView, Tile } from '@faromi/engine';
import { type ClothKind, type Material, type RackKind, type TileDesign, type TileStyle, backTexture, checkTexture, clearTextures, chipTexture, dashedBoxTexture, edgeTexture, faceTexture, labelTexture, rackTexture, tableTexture } from './textures';
import { motionOff } from '../look';

/**
 * The table in 3D, seen from the player's own seat. The player's own rack stays a flat panel under
 * the scene; everything on the table is here: the others' racks, all melds, the talon, the adulap
 * and the discard stacks. Drop targets carry their key in userData.drop, like data-drop in 2D.
 */

export type Side = 'bottom' | 'left' | 'top' | 'right';
export type Corner = 'bl' | 'tl' | 'tr' | 'br';
/** Highlight of a target: '' none, 'can' may be used, 'ok' a dragged tile fits, 'over' it will drop here. */
export type Glow = '' | 'can' | 'ok' | 'over';

export interface Scene3DProps {
  view: PlayerView;
  material: Material;
  design: TileDesign;
  cloth: ClothKind;
  rack: RackKind;
  fourth: 'green' | 'black';
  /** Tile colours and shapes (colour-blind options). */
  tileStyle?: TileStyle;
  /** The chip over a robbed meld, e.g. "30 pont · rabolt". */
  robbedTag: (points: number) => string;
  names: string[];
  isBot: (seat: number) => boolean;
  sideOf: (seat: number) => Side;
  cornerOf: (seat: number) => Corner;
  /** Text under a player's name (dealer, stolen points). */
  subtitle: (seat: number) => string;
  canTakeDs: (seat: number) => boolean;
  onTakeDs: (seat: number) => void;
  /** Pointer pressed on a discard stack's top tile: may start dragging it. */
  onDsPress?: (seat: number, e: PointerEvent) => void;
  canMainDraw: boolean;
  onTalon: () => void;
  canTakeAdulap: boolean;
  onAdulap: () => void;
  /** Drop-target state of a key ("discard", "table", "meld:1", "joker:1:5"). */
  glow: (key: string) => Glow;
  /** Click on a meld with tiles selected: add or rob. */
  meldClick: (meld: Meld) => (() => void) | undefined;
  /** A click on the table that hit nothing clickable. */
  onMiss?: () => void;
  /** The viewer's melds that are ready to lay (ids -1, -2, ...), shown after their laid melds. */
  staged?: Meld[];
  canLay?: boolean;
  onLay?: () => void;
  /** A click on a staged meld sends its tiles back to the rack. */
  onUnstage?: (index: number) => void;
  /** A click on a staged run's end joker moves it to the other end; false when it can't. */
  onFlipStaged?: (index: number, tileId: number) => boolean;
  onJoker?: (meld: Meld, jokerId: number) => void;
  inert: (meld: Meld) => boolean;
  /** Filled by the scene: drop keys under a screen point, nearest first. */
  pickRef: MutableRefObject<((x: number, y: number) => string[]) | null>;
}

const TW = 3;
const TD = 4;
const ACCENT = '#f2c14e';

// ---------- shared geometry and materials ----------

function roundedRect(w: number, h: number, r: number): THREE.Shape {
  const s = new THREE.Shape();
  const x = -w / 2;
  const y = -h / 2;
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y);
  s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r);
  s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h);
  s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r);
  s.quadraticCurveTo(x, y, x + r, y);
  return s;
}

const geoCache = new Map<string, THREE.BufferGeometry>();
function tileGeometry(h: number): THREE.BufferGeometry {
  const key = `tile${h}`;
  let g = geoCache.get(key);
  if (!g) {
    const bevel = 0.07;
    g = new THREE.ExtrudeGeometry(roundedRect(TW - 2 * bevel, TD - 2 * bevel, 0.32), {
      depth: h - 2 * bevel,
      bevelEnabled: true,
      bevelThickness: bevel,
      bevelSize: bevel,
      bevelSegments: 2,
      curveSegments: 5,
    });
    g.rotateX(-Math.PI / 2);
    g.translate(0, bevel, 0);
    geoCache.set(key, g);
  }
  return g;
}
function faceGeometry(): THREE.BufferGeometry {
  let g = geoCache.get('face');
  if (!g) {
    g = new THREE.ShapeGeometry(roundedRect(TW - 0.12, TD - 0.12, 0.28));
    // ShapeGeometry UVs are in shape units: map them to 0..1.
    const uv = g.attributes.uv!;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) + (TW - 0.12) / 2) / (TW - 0.12), (uv.getY(i) + (TD - 0.12) / 2) / (TD - 0.12));
    g.rotateX(-Math.PI / 2);
    geoCache.set('face', g);
  }
  return g;
}

const matCache = new Map<string, THREE.Material>();
function cached<T extends THREE.Material>(key: string, make: () => T): T {
  let m = matCache.get(key) as T | undefined;
  if (!m) {
    m = make();
    matCache.set(key, m);
  }
  return m;
}
const bodyMaterial = (material: Material) =>
  cached(`body${material}`, () =>
    material === 'plastic'
      ? new THREE.MeshStandardMaterial({ color: '#efe6cc', roughness: 0.38 })
      : new THREE.MeshStandardMaterial({ color: '#ffffff', map: edgeTexture('wood'), roughness: 0.7 }),
  );
const backMaterial = (material: Material) => cached(`back${material}`, () => new THREE.MeshStandardMaterial({ map: backTexture(material), roughness: material === 'plastic' ? 0.4 : 0.75 }));
/** The colour the 4th-colour tiles are drawn in; set by Scene3D from the player's look. */
let fourthShown: 'green' | 'black' = 'green';
let designShown: TileDesign = 'painted';
let styleShown: TileStyle = { palette: 'classic', shapes: false };
const shown = (c: Color): Color => (c === 'green' || c === 'black' ? fourthShown : c);
const faceMaterial = (material: Material, tile: Tile, standsFor?: { color: Color; value: number }) => {
  const tex = faceTexture(material, designShown, { ...tile, color: shown(tile.color) }, standsFor && { ...standsFor, color: shown(standsFor.color) }, styleShown);
  return cached(`face${tex.uuid}`, () => new THREE.MeshStandardMaterial({ map: tex, roughness: material === 'plastic' ? 0.35 : 0.7 }));
};
const thickness = (material: Material) => (material === 'plastic' ? 0.75 : 0.6);

// ---------- flying tiles ----------

/**
 * Where every tile was last seen (world space), so a tile that moves glides from there:
 * a meld that shifts, a discard, a robbed tile. A tile nobody could see (an opponent's lay or
 * discard) comes from its spawn point, the owner's rack. Nothing flies on the first frame of a round.
 */
const flights = new Map<number, THREE.Vector3>();
let flightsReady = false;
let flightsRound = -1;
const FLY_MS = 480;

function useFlight(group: MutableRefObject<THREE.Group | null>, id: number | undefined, position: [number, number, number] | undefined, spawn?: [number, number, number]) {
  const { invalidate } = useThree();
  const anim = useRef<{ from: THREE.Vector3; to: THREE.Vector3; t0: number } | null>(null);
  const [px, py, pz] = position ?? [0, 0, 0];
  useLayoutEffect(() => {
    const g = group.current;
    if (!g || id === undefined) return;
    g.updateWorldMatrix(true, false);
    const here = g.getWorldPosition(new THREE.Vector3());
    const known = flights.get(id);
    const from = known ?? (spawn ? new THREE.Vector3(...spawn) : null);
    flights.set(id, here);
    if (!flightsReady || !from || from.distanceTo(here) < 1.5) return;
    if (motionOff()) return;
    const to = g.position.clone();
    const fromLocal = g.parent ? g.parent.worldToLocal(from.clone()) : from.clone();
    anim.current = { from: fromLocal, to, t0: performance.now() };
    g.position.copy(fromLocal);
    invalidate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, px, py, pz]);
  useFrame(() => {
    const a = anim.current;
    const g = group.current;
    if (!a || !g) return;
    const t = Math.min(1, (performance.now() - a.t0) / FLY_MS);
    const e = 1 - Math.pow(1 - t, 3);
    g.position.lerpVectors(a.from, a.to, e);
    g.position.y += Math.sin(Math.PI * t) * Math.min(6, a.from.distanceTo(a.to) * 0.25);
    if (t >= 1) {
      g.position.copy(a.to);
      anim.current = null;
    }
    invalidate();
  });
}

/** Inside the canvas: after each commit, tiles may fly (the first commit of a round only records them). */
function FlightsReady() {
  useEffect(() => {
    flightsReady = true;
  });
  return null;
}

// ---------- pieces ----------

/** One tile lying on the table, face up (or down). Its top is at y = thickness. */
function TileMesh(props: {
  tile?: Tile;
  material: Material;
  position?: [number, number, number];
  rotationY?: number;
  faceDown?: boolean;
  standsFor?: { color: Color; value: number };
  drop?: string;
  onClick?: (e: ThreeEvent<MouseEvent>) => void;
  onPointerDown?: (e: ThreeEvent<PointerEvent>) => void;
  /** World point a newly seen tile flies in from. */
  spawn?: [number, number, number];
}) {
  const h = thickness(props.material);
  const ref = useRef<THREE.Group>(null);
  useFlight(ref, props.faceDown ? undefined : props.tile?.id, props.position, props.spawn);
  return (
    <group
      ref={ref}
      position={props.position}
      rotation={[0, props.rotationY ?? 0, 0]}
      userData={props.drop ? { drop: props.drop, tile: props.tile?.id } : { tile: props.tile?.id }}
      onClick={props.onClick}
      onPointerDown={props.onPointerDown}
    >
      <mesh geometry={tileGeometry(h)} material={[props.faceDown ? backMaterial(props.material) : bodyMaterial(props.material), bodyMaterial(props.material)]} castShadow receiveShadow />
      {!props.faceDown && props.tile && (
        <mesh geometry={faceGeometry()} material={faceMaterial(props.material, props.tile, props.standsFor)} position={[0, h + 0.004, 0]} />
      )}
    </group>
  );
}

/** A soft rounded glow lying on the table under something that can be used or dropped on. */
function Halo(props: { w: number; d: number; position: [number, number, number]; rotationY?: number; glow: Glow; strong?: boolean }) {
  const geo = useMemo(() => {
    const g = new THREE.ShapeGeometry(roundedRect(props.w, props.d, Math.min(1.2, props.w / 4)));
    g.rotateX(-Math.PI / 2);
    return g;
  }, [props.w, props.d]);
  if (!props.glow) return null;
  const opacity = props.glow === 'over' ? 0.85 : props.glow === 'ok' ? 0.45 : props.strong ? 0.3 : 0.2;
  return (
    <mesh geometry={geo} position={props.position} rotation={[0, props.rotationY ?? 0, 0]} renderOrder={1}>
      <meshBasicMaterial color={ACCENT} transparent opacity={opacity} depthWrite={false} />
    </mesh>
  );
}

/** Highlights under the pointer: piles light up a little when they can be used, more under the mouse. */
function useHover(): [boolean, { onPointerOver: (e: ThreeEvent<PointerEvent>) => void; onPointerOut: () => void }] {
  const [hover, setHover] = useState(false);
  return [
    hover,
    {
      onPointerOver: (e) => {
        e.stopPropagation();
        setHover(true);
      },
      onPointerOut: () => setHover(false),
    },
  ];
}

const SIDE_ROT: Record<Side, number> = { bottom: 0, top: Math.PI, left: -Math.PI / 2, right: Math.PI / 2 };
const RACK_POS: Record<Side, [number, number]> = { bottom: [0, 36], top: [0, -30], left: [-47, 0], right: [47, 0] };

/** A rack seen from the table: plank leaning away from its owner, two triangular feet, a ledge. */
function Rack(props: { side: Side; kind: RackKind; label: THREE.Texture; onTurn: boolean; tall: boolean }) {
  const [x0, z0] = RACK_POS[props.side];
  // Compact phone table: the side racks just peek in at the edges.
  const x = props.tall && x0 !== 0 ? Math.sign(x0) * 31 : x0;
  const z = props.tall && props.side === 'top' ? -37 : z0;
  const len = props.side === 'left' || props.side === 'right' ? 38 : 44;
  const wood = props.kind === 'pine' || props.kind === 'walnut';
  const plank = cached(`plank${props.kind}`, () => new THREE.MeshStandardMaterial({ map: rackTexture(props.kind), roughness: wood ? 0.75 : 0.5 }));
  // One sheet seen from the side as a staircase (thicker at the bottom): the lower row of tiles stands
  // on the bottom step, the upper row on the middle step. It leans back, held by two triangular feet.
  const { sheet, foot } = useMemo(() => {
    const t = 0.55;
    const step = 0.85;
    const s = new THREE.Shape();
    s.moveTo(0, 0);
    s.lineTo(t + 2 * step, 0);
    s.lineTo(t + 2 * step, 0.9);
    s.lineTo(t + step, 0.9);
    s.lineTo(t + step, 4.4);
    s.lineTo(t, 4.4);
    s.lineTo(t, 8);
    s.lineTo(0, 8);
    s.lineTo(0, 0);
    const sheet = new THREE.ExtrudeGeometry(s, { depth: len, bevelEnabled: false });
    sheet.rotateY(-Math.PI / 2);
    sheet.translate(len / 2, 0, 0);
    const f = new THREE.Shape();
    f.moveTo(0, 0);
    f.lineTo(-5.2, 0);
    f.lineTo(-1.2, 4.6);
    f.lineTo(0, 0);
    const foot = new THREE.ExtrudeGeometry(f, { depth: 0.8, bevelEnabled: false });
    foot.rotateY(-Math.PI / 2);
    foot.translate(0.4, 0, 0);
    return { sheet, foot };
  }, [len]);
  const footMat = cached(`foot${props.kind}`, () =>
    props.kind === 'pine'
      ? new THREE.MeshStandardMaterial({ map: backTexture('wood'), roughness: 0.8 })
      : new THREE.MeshStandardMaterial({ color: props.kind === 'walnut' ? '#6b4528' : props.kind === 'white' ? '#dcd8ce' : '#16181b', roughness: wood ? 0.8 : 0.5 }),
  );
  const sideOffScreen = (props.side === 'left' || props.side === 'right') && props.tall;
  return (
    <>
    <group position={[x, 0, z]} rotation={[0, SIDE_ROT[props.side], 0]}>
      <Halo w={len + 4} d={7} position={[0, 0.02, -1.2]} glow={props.onTurn ? 'can' : ''} strong />
      <mesh geometry={sheet} material={plank} rotation={[-0.26, 0, 0]} castShadow receiveShadow />
      {[-len / 2 + 7, len / 2 - 7].map((fx) => (
        <mesh key={fx} geometry={foot} material={footMat} position={[fx, 0, 0.2]} castShadow />
      ))}
      {!sideOffScreen && (
        <sprite position={[0, 3, -6.5]} scale={[14, 3.5, 1]}>
          <spriteMaterial map={props.label} transparent depthWrite={false} toneMapped={false} />
        </sprite>
      )}
    </group>
    {sideOffScreen && (
      // Tall phone screens cut off the side racks: the name goes in the free corner above the melds.
      <sprite position={[props.side === 'left' ? -25 : 25, 3, -33.5]} scale={[11, 2.75, 1]}>
        <spriteMaterial map={props.label} transparent depthWrite={false} toneMapped={false} />
      </sprite>
    )}
    </>
  );
}

// ---------- layout of melds in front of each player ----------
// The four zones never overlap: top/bottom use |x| <= 20 and |z| >= 11,
// left/right use |x| >= 21 and |z| <= 18. The centre (|x| < 20, |z| < 11)
// holds the talon, the adulap and the discard stacks.

interface Zone {
  origin: [number, number];
  along: [number, number];
  wrap: [number, number];
  length: number;
  step: number;
  rowStep: number;
  /** Turn of the tiles: side players' melds face them, rotated by 90°. */
  rot: number;
}
const ZONES: Record<Side, Zone> = {
  bottom: { origin: [-20, 11], along: [1, 0], wrap: [0, 1], length: 40, step: TW + 0.12, rowStep: TD + 0.9, rot: 0 },
  top: { origin: [-20, -11], along: [1, 0], wrap: [0, -1], length: 40, step: TW + 0.12, rowStep: TD + 0.9, rot: 0 },
  left: { origin: [-21, -18], along: [0, 1], wrap: [-1, 0], length: 36, step: TW + 0.12, rowStep: TD + 0.9, rot: -Math.PI / 2 },
  right: { origin: [21, 18], along: [0, -1], wrap: [1, 0], length: 36, step: TW + 0.12, rowStep: TD + 0.9, rot: Math.PI / 2 },
};

interface Placed {
  meld: Meld;
  tiles: { tile: Tile; x: number; z: number; standsFor?: { color: Color; value: number } }[];
  rot: number;
  box: { x: number; z: number; w: number; d: number };
}

/**
 * Tall phone screens have little room across but plenty up and down: the side players' melds run
 * the whole depth of the table (past the top and bottom zones, which stay within |x| <= 20).
 */
const TALL_SIDE: Partial<Record<Side, Partial<Zone>>> = {
  // Compact phone table (Dave, 2026-12-18): everything closer to the centre, so the camera can
  // come closer and the tiles show bigger. Top/bottom |x| <= 14.5, sides |x| >= 16.
  bottom: { origin: [-14.5, 10.5], length: 29 },
  top: { origin: [-14.5, -10.5], length: 29 },
  left: { origin: [-16, -27], length: 54 },
  right: { origin: [16, 27], length: 54 },
};

function zoneOf(side: Side, tall: boolean): Zone {
  return tall && TALL_SIDE[side] ? { ...ZONES[side], ...TALL_SIDE[side] } : ZONES[side];
}

function layoutMelds(melds: Meld[], side: Side, tall = false): Placed[] {
  const zone = zoneOf(side, tall);
  // First pass: which row each meld goes in and where along the row it starts.
  const plan: { m: Meld; items: { tile: Tile; standsFor?: { color: Color; value: number }; at: number }[]; row: number; start: number; len: number }[] = [];
  const rowLen: number[] = [];
  let a = 0;
  let row = 0;
  for (const m of melds) {
    const items: { tile: Tile; standsFor?: { color: Color; value: number }; at: number }[] = [];
    let k = 0;
    if (m.kind === 'run') {
      m.cells.forEach((c, i) => {
        const prev = m.cells[i - 1];
        if (prev && c.pos !== prev.pos + 1) k += 0.12;
        items.push({ tile: c.tile, at: k++, standsFor: c.tile.joker ? { color: m.color, value: c.pos === 14 ? 1 : c.pos } : undefined });
      });
    } else m.cells.forEach((c) => items.push({ tile: c.tile, at: k++, standsFor: c.tile.joker ? { color: c.color, value: m.value } : undefined }));
    const len = k * zone.step;
    if (a > 0 && a + len > zone.length) {
      row++;
      a = 0;
    }
    plan.push({ m, items, row, start: a, len });
    rowLen[row] = a + len;
    a += len + 1.6;
  }
  // Second pass: every row is centred in the zone (Dave, 2026-12-18).
  const out: Placed[] = [];
  for (const p of plan) {
    const shift = Math.max(0, (zone.length - rowLen[p.row]!) / 2);
    const pos = (t: number) => {
      const along = shift + p.start + t * zone.step + zone.step / 2;
      const across = p.row * zone.rowStep + zone.rowStep / 2;
      return [zone.origin[0] + zone.along[0] * along + zone.wrap[0] * across, zone.origin[1] + zone.along[1] * along + zone.wrap[1] * across] as const;
    };
    const tiles = p.items.map((it) => {
      const [x, z] = pos(it.at);
      return { tile: it.tile, standsFor: it.standsFor, x, z };
    });
    const xs = tiles.map((t) => t.x);
    const zs = tiles.map((t) => t.z);
    const turned = zone.rot !== 0;
    const box = {
      x: (Math.min(...xs) + Math.max(...xs)) / 2,
      z: (Math.min(...zs) + Math.max(...zs)) / 2,
      w: Math.max(...xs) - Math.min(...xs) + (turned ? TD : TW) + 1,
      d: Math.max(...zs) - Math.min(...zs) + (turned ? TW : TD) + 1,
    };
    out.push({ meld: p.m, tiles, box, rot: zone.rot });
  }
  return out;
}

function MeldGroup(props: { placed: Placed; material: Material; glow: (key: string) => Glow; onClick?: () => void; onJoker?: (id: number) => void; inert: boolean; tag?: string | null; spawn?: [number, number, number] }) {
  const { placed, material } = props;
  const key = `meld:${placed.meld.id}`;
  const h = thickness(material);
  return (
    <group
      userData={{ drop: key }}
      onClick={
        props.onClick
          ? (e) => {
              e.stopPropagation();
              props.onClick!();
            }
          : undefined
      }
    >
      <Halo w={placed.box.w} d={placed.box.d} position={[placed.box.x, 0.02, placed.box.z]} glow={props.glow(key)} />
      {placed.tiles.map((t) => {
        const jkey = `joker:${placed.meld.id}:${t.tile.id}`;
        return (
          <group key={t.tile.id}>
            {t.tile.joker && <Halo w={TW + 0.8} d={TD + 0.8} position={[t.x, 0.03, t.z]} rotationY={placed.rot} glow={props.glow(jkey)} />}
            <TileMesh
              tile={t.tile}
              material={material}
              position={[t.x, 0, t.z]}
              rotationY={placed.rot}
              standsFor={t.standsFor}
              spawn={props.spawn}
              drop={t.tile.joker ? jkey : undefined}
              onClick={
                t.tile.joker && props.onJoker
                  ? (e) => {
                      e.stopPropagation();
                      props.onJoker!(t.tile.id);
                    }
                  : undefined
              }
            />
          </group>
        );
      })}
      {props.tag && (
        <sprite position={[placed.box.x, h + 2.2, placed.box.z - placed.box.d / 2 + 0.6]} scale={[7, 1.75, 1]} renderOrder={3}>
          <spriteMaterial map={chipTexture(props.tag)} transparent depthTest={false} depthWrite={false} toneMapped={false} />
        </sprite>
      )}
      {props.inert && (
        <mesh position={[placed.box.x, h + 0.05, placed.box.z]} rotation={[-Math.PI / 2, 0, 0]} renderOrder={2}>
          <planeGeometry args={[placed.box.w - 0.6, placed.box.d - 0.6]} />
          <meshBasicMaterial color="#000000" transparent opacity={0.42} depthWrite={false} />
        </mesh>
      )}
    </group>
  );
}

/** A meld ready to lay: its tiles inside a yellow dashed outline; the last one has the yellow ✓ button. */
function StagedGroup(props: { placed: Placed; material: Material; spawn: [number, number, number]; onClick?: (tileId: number | null) => void; button?: { can: boolean; onLay?: () => void } }) {
  const { placed, material } = props;
  const h = thickness(material);
  const turned = placed.rot !== 0;
  // The button sits just past the meld's end, along the zone.
  const bx = turned ? placed.box.x : placed.box.x + placed.box.w / 2 + 2;
  const bz = turned ? placed.box.z + placed.box.d / 2 + 2 : placed.box.z;
  const [hover, hoverProps] = useHover();
  return (
    <group>
      <group
        onClick={
          props.onClick
            ? (e) => {
                e.stopPropagation();
                let id: number | null = null;
                for (let o: THREE.Object3D | null = e.object; o && id === null; o = o.parent) id = (o.userData?.tile as number | undefined) ?? null;
                props.onClick!(id);
              }
            : undefined
        }
      >
        <mesh position={[placed.box.x, 0.025, placed.box.z]} rotation={[-Math.PI / 2, 0, 0]} renderOrder={1}>
          <planeGeometry args={[placed.box.w + 0.4, placed.box.d + 0.4]} />
          <meshBasicMaterial map={dashedBoxTexture(placed.box.w + 0.4, placed.box.d + 0.4)} transparent depthWrite={false} toneMapped={false} />
        </mesh>
        {placed.tiles.map((t) => (
          <TileMesh key={t.tile.id} tile={t.tile} material={material} position={[t.x, 0, t.z]} rotationY={placed.rot} standsFor={t.standsFor} spawn={props.spawn} />
        ))}
      </group>
      {props.button && (
        <group
          position={[bx, 0, bz]}
          userData={{ id: 'lay' }}
          scale={hover && props.button.can ? 1.12 : 1}
          {...hoverProps}
          onClick={(e) => {
            e.stopPropagation();
            if (props.button!.can) props.button!.onLay?.();
          }}
        >
          <mesh position={[0, h / 2 + 0.1, 0]} castShadow>
            <cylinderGeometry args={[1.5, 1.5, h + 0.2, 40]} />
            <meshStandardMaterial color={props.button.can ? ACCENT : '#8d8470'} roughness={0.5} />
          </mesh>
          <mesh position={[0, h + 0.22, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <circleGeometry args={[1.5, 40]} />
            <meshBasicMaterial map={checkTexture(props.button.can)} toneMapped={false} />
          </mesh>
        </group>
      )}
    </group>
  );
}

// ---------- centre: talon, adulap, discard stacks ----------

/** Depth of the talon's first row: a little toward the viewer from the centre. */
const TALON_Z = 0.5;

/** The adulap lies right beside the talon, level with its middle. */
/** Stacks per talon row: 8 on wide screens, two rows on the compact phone table. */
function talonPerRow(stacks: number, tall: boolean): number {
  return tall ? 4 : 8;
}
/** Depth of the first talon row; on the compact table the rows are centred on the middle. */
function talonZ(tall: boolean, rows: number): number {
  return tall ? -((rows - 1) * (TD + 0.5)) / 2 : TALON_Z;
}

function adulapPos(talonCount: number, tall = false): { x: number; z: number } {
  const stacks = Math.max(1, Math.ceil(talonCount / 7));
  const perRow = talonPerRow(stacks, tall);
  const rows = Math.ceil(stacks / perRow);
  const width = Math.min(stacks, perRow) * (TW + 0.25);
  return { x: width / 2 + TW / 2 + 1.2, z: talonZ(tall, rows) + ((rows - 1) * (TD + 0.5)) / 2 };
}

function Talon(props: { count: number; material: Material; can: boolean; onClick: () => void; tall?: boolean }) {
  const [hover, events] = useHover();
  const h = thickness(props.material) + 0.02;
  const stacks: number[] = [];
  for (let left = props.count; left > 0; left -= 7) stacks.push(Math.min(7, left));
  const perRow = talonPerRow(stacks.length, !!props.tall);
  const rows = Math.ceil(stacks.length / perRow);
  const tz = talonZ(!!props.tall, rows);
  const width = Math.min(stacks.length, perRow) * (TW + 0.25);
  return (
    <group
      {...events}
      userData={{ id: 'talon' }}
      onClick={
        props.can
          ? (e) => {
              e.stopPropagation();
              props.onClick();
            }
          : undefined
      }
    >
      <Halo w={width + 1.5} d={rows * (TD + 0.5) + 1.5} position={[0, 0.02, tz + ((rows - 1) * (TD + 0.5)) / 2]} glow={props.can ? (hover ? 'ok' : 'can') : ''} />
      {stacks.map((n, i) => {
        const x = (i % perRow) * (TW + 0.25) - width / 2 + TW / 2 + 0.12;
        const z = tz + Math.floor(i / perRow) * (TD + 0.5);
        return Array.from({ length: n }, (_, j) => <TileMesh key={`${i}-${j}`} material={props.material} faceDown position={[x, j * h, z]} />);
      })}
    </group>
  );
}

const CORNER_POS: Record<Corner, [number, number, number]> = {
  bl: [-16.5, 6.8, -Math.PI / 4],
  br: [16.5, 6.8, Math.PI / 4],
  tl: [-16.5, -6.8, Math.PI / 4],
  tr: [16.5, -6.8, -Math.PI / 4],
};

function DiscardStack(props: {
  tall?: boolean;
  id: string;
  corner: Corner;
  top: Tile | null;
  count: number;
  material: Material;
  glow: Glow;
  drop?: string;
  onClick?: () => void;
  onPress?: (e: PointerEvent) => void;
  /** The owner's rack: a new discard flies in from there. */
  spawn?: [number, number, number];
}) {
  const [hover, events] = useHover();
  const [cx, cz, rot] = CORNER_POS[props.corner];
  // Compact phone table: the discard stacks sit closer to the talon.
  const x = props.tall ? Math.sign(cx) * 12.5 : cx;
  const z = props.tall ? Math.sign(cz) * 7 : cz;
  // Only a discard (the stack grew) flies in; a tile uncovered by a take stays put.
  const lastCount = useRef(props.count);
  const grew = props.count > lastCount.current;
  useEffect(() => {
    lastCount.current = props.count;
  });
  const h = thickness(props.material) + 0.02;
  const n = Math.min(props.count, 6);
  const glow: Glow = props.glow === 'can' && hover ? 'ok' : props.glow;
  return (
    <group position={[x, 0, z]} rotation={[0, rot, 0]} userData={props.drop ? { drop: props.drop, id: props.id } : { id: props.id }} {...events}>
      <Halo w={TW + 1.6} d={TD + 1.6} position={[0, 0.02, 0]} glow={glow} />
      {n === 0 && (
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.03, 0]}>
          <planeGeometry args={[TW, TD]} />
          <meshBasicMaterial color="#ffffff" transparent opacity={0.08} depthWrite={false} />
        </mesh>
      )}
      {Array.from({ length: n }, (_, j) => (
        <TileMesh
          key={j}
          material={props.material}
          tile={j === n - 1 ? (props.top ?? undefined) : undefined}
          faceDown={j !== n - 1 || !props.top}
          spawn={j === n - 1 && grew ? props.spawn : undefined}
          position={[Math.sin(j * 2.3) * 0.15, j * h, Math.cos(j * 1.7) * 0.15]}
          rotationY={Math.sin(j * 3.1) * 0.05}
          onClick={
            j === n - 1 && props.onClick
              ? (e) => {
                  e.stopPropagation();
                  props.onClick!();
                }
              : undefined
          }
          onPointerDown={
            j === n - 1 && props.onPress
              ? (e) => {
                  e.stopPropagation();
                  props.onPress!(e.nativeEvent);
                }
              : undefined
          }
        />
      ))}
    </group>
  );
}

function Adulap(props: { tile: Tile | null; material: Material; can: boolean; onClick: () => void; x: number; z: number }) {
  const [hover, events] = useHover();
  if (!props.tile) return null;
  return (
    <group position={[props.x, 0, props.z]} userData={{ id: 'adulap' }} {...events}>
      <Halo w={TW + 1.6} d={TD + 1.6} position={[0, 0.02, 0]} glow={props.can ? (hover ? 'ok' : 'can') : ''} />
      <TileMesh
        tile={props.tile}
        material={props.material}
        onClick={
          props.can
            ? (e) => {
                e.stopPropagation();
                props.onClick();
              }
            : undefined
        }
      />
    </group>
  );
}

// ---------- camera, picking, scene ----------

/** Places the camera at the viewer's seat so the whole table fits, wide or tall screen. */
function CameraRig(props: { onTall: (tall: boolean) => void }) {
  const { camera, size, invalidate } = useThree();
  useEffect(() => {
    const aspect = size.width / Math.max(1, size.height);
    props.onTall(aspect < 1.2);
    // The table is about 110 wide and 90 deep: move back on narrow screens.
    // Wide screens: look across the table from the seat. Tall phone screens: more from above, so the
    // melds stay readable and the far ends of the side racks may fall off the edges.
    // On tall screens (the compact table) the side players' melds reach |x| = 26 and the side racks
    // peek in at the edges.
    const halfFov = ((36 / 2) * Math.PI) / 180;
    const dist = aspect >= 1.2 ? 72 * Math.max(1, 1.75 / aspect) : Math.max(50 * Math.max(1, 1.4 / aspect), 30 / (Math.tan(halfFov) * aspect));
    const elev = ((aspect >= 1.2 ? 56 : 72) * Math.PI) / 180;
    const target = new THREE.Vector3(0, 0, aspect >= 1.2 ? 1.5 : 0);
    camera.position.set(0, target.y + dist * Math.sin(elev), target.z + dist * Math.cos(elev));
    camera.lookAt(target);
    camera.updateProjectionMatrix();
    invalidate();
  }, [camera, size, invalidate]);
  return null;
}

function Picker(props: { pickRef: MutableRefObject<((x: number, y: number) => string[]) | null> }) {
  const { camera, scene, gl } = useThree();
  useEffect(() => {
    const ray = new THREE.Raycaster();
    props.pickRef.current = (x, y) => {
      const r = gl.domElement.getBoundingClientRect();
      const ndc = new THREE.Vector2(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(ndc, camera);
      const keys: string[] = [];
      for (const hit of ray.intersectObjects(scene.children, true)) {
        for (let o: THREE.Object3D | null = hit.object; o; o = o.parent) {
          const k = o.userData?.drop as string | undefined;
          if (k && !keys.includes(k)) keys.push(k);
          // The tile under the pointer, so a drop can tell which end of a meld it is near.
          const id = o.userData?.tile as number | undefined;
          if (id !== undefined && !keys.some((x) => x.startsWith('tile:'))) keys.push(`tile:${id}`);
        }
      }
      return keys;
    };
    // For automated browser tests: where an object (by drop key or id) is on the screen.
    (window as unknown as { faromi3d?: unknown }).faromi3d = {
      locate: (name: string) => {
        let found: THREE.Object3D | null = null;
        scene.traverse((o) => {
          if (!found && (o.userData?.drop === name || o.userData?.id === name)) found = o;
        });
        if (!found) return null;
        const box = new THREE.Box3().setFromObject(found);
        const p = box.getCenter(new THREE.Vector3());
        p.y = box.max.y;
        p.project(camera);
        const r = gl.domElement.getBoundingClientRect();
        return { x: r.left + ((p.x + 1) / 2) * r.width, y: r.top + ((1 - p.y) / 2) * r.height };
      },
      /** Where a tile was last seen on the 3D table (screen point), so a tile taken to the rack flies from there. */
      where: (id: number) => {
        const w = flights.get(id);
        if (!w) return null;
        const p = w.clone().project(camera);
        const r = gl.domElement.getBoundingClientRect();
        return { x: r.left + ((p.x + 1) / 2) * r.width, y: r.top + ((1 - p.y) / 2) * r.height };
      },
    };
    return () => {
      props.pickRef.current = null;
    };
  }, [camera, scene, gl, props.pickRef]);
  return null;
}

/** The page around the table, a little darker than the cloth. */
const BACKDROP: Record<ClothKind, string> = { walnut: '#1a1412', linen: '#8a8578', felt: '#1f4a30', blue: '#1d3350', burgundy: '#4a1820' };

/**
 * Phones may drop the graphics context (low memory, a long time in the background). The table then
 * showed black or dark (Dave, 2026-12-18), so the whole scene is built again on a fresh context.
 */
function watchContext(gl: THREE.WebGLRenderer, rebuild: () => void) {
  const el = gl.domElement;
  let done = false;
  const again = () => {
    if (done) return;
    done = true;
    matCache.clear();
    geoCache.clear();
    clearTextures();
    rebuild();
  };
  el.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    reportError(new Error('WebGL context lost'), '3d');
    // Some phones never send "restored": rebuild when the page is looked at again.
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        document.removeEventListener('visibilitychange', onVisible);
        setTimeout(again, 300);
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    if (document.visibilityState === 'visible') setTimeout(again, 1500);
  });
  el.addEventListener('webglcontextrestored', again);
}

export function Scene3D(props: Scene3DProps) {
  const [gen, setGen] = useState(0);
  const { view, material } = props;
  fourthShown = props.fourth;
  designShown = props.design;
  styleShown = props.tileStyle ?? { palette: 'classic', shapes: false };
  const n = view.playerCount;
  const seats = Array.from({ length: n }, (_, s) => s);
  const table = useMemo(() => tableTexture(props.cloth), [props.cloth]);
  const ownSide = props.sideOf(view.seat);
  const [tall, setTall] = useState(false);
  const ownZone = zoneOf(ownSide, tall);
  if (flightsRound !== view.round) {
    flights.clear();
    flightsReady = false;
    flightsRound = view.round;
  }
  useEffect(
    () => () => {
      flights.clear();
      flightsReady = false;
      flightsRound = -1;
    },
    [],
  );
  const spawnOf = (s: number): [number, number, number] => {
    const [x, z] = RACK_POS[props.sideOf(s)];
    return [x, 4, z];
  };
  return (
    <Canvas
      key={gen}
      onCreated={({ gl }) => watchContext(gl, () => setGen((g) => g + 1))}
      shadows dpr={[1, 2]} frameloop="demand" gl={{ toneMapping: THREE.NeutralToneMapping }} camera={{ fov: 36, near: 1, far: 600, position: [0, 74, 50] }} onPointerMissed={(e) => e.type === 'click' && props.onMiss?.()}>
      <CameraRig onTall={setTall} />
      <FlightsReady />
      <Picker pickRef={props.pickRef} />
      <color attach="background" args={[BACKDROP[props.cloth]]} />
      <ambientLight intensity={0.85} />
      <hemisphereLight args={['#fff6e6', '#3a2d22', 0.65]} />
      <directionalLight
        position={[-30, 80, 40]}
        intensity={2.1}
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-70}
        shadow-camera-right={70}
        shadow-camera-top={60}
        shadow-camera-bottom={-60}
        shadow-bias={-0.0004}
      />
      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[140, 110]} />
        <meshStandardMaterial map={table} roughness={0.85} />
      </mesh>
      {/* The viewer's own table area: dropping tiles here stages a new meld. */}
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, 0.01, ownZone.origin[1] + 9]}
        userData={{ drop: 'table' }}
      >
        <planeGeometry args={[ownZone.length + 1, 18]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>
      <Halo w={ownZone.length + 1} d={18} position={[0, 0.015, ownZone.origin[1] + 9]} glow={props.glow('table')} />
      {seats.map((s) => {
        const side = props.sideOf(s);
        const onTurn = view.phase === 'play' && view.turn.seat === s;
        const own = view.melds.filter((m) => m.owner === s);
        const placed = layoutMelds(s === view.seat && props.staged ? [...own, ...props.staged] : own, side, tall);
        const lastStaged = placed.filter((p) => p.meld.id < 0).at(-1);
        return (
          <group key={s}>
            {s !== view.seat && (
              <Rack side={side} kind={props.rack} tall={tall} onTurn={onTurn} label={labelTexture(props.names[s]!, props.subtitle(s), onTurn, props.isBot(s))} />
            )}
            {placed.map((p) =>
              p.meld.id < 0 ? (
                <StagedGroup
                  key={p.meld.id}
                  placed={p}
                  material={material}
                  spawn={spawnOf(s)}
                  onClick={
                    props.onUnstage
                      ? (id) => {
                          const i = -1 - p.meld.id;
                          if (id !== null && props.onFlipStaged?.(i, id)) return;
                          props.onUnstage!(i);
                        }
                      : undefined
                  }
                  button={p === lastStaged ? { can: !!props.canLay, onLay: props.onLay } : undefined}
                />
              ) : (
              <MeldGroup
                key={p.meld.id}
                placed={p}
                material={material}
                glow={props.glow}
                onClick={props.meldClick(p.meld)}
                onJoker={props.onJoker ? (id) => props.onJoker!(p.meld, id) : undefined}
                inert={props.inert(p.meld)}
                tag={p.meld.robbed ? props.robbedTag(p.meld.ownerPoints) : null}
                spawn={spawnOf(s)}
              />
              ),
            )}
            <DiscardStack
              id={`ds:${s}`}
              corner={props.cornerOf(s)}
              tall={tall}
              top={view.discards[s]!.top}
              count={view.discards[s]!.count}
              material={material}
              drop={s === view.seat ? 'discard' : undefined}
              glow={s === view.seat ? props.glow('discard') : props.canTakeDs(s) ? 'can' : ''}
              onClick={props.canTakeDs(s) ? () => props.onTakeDs(s) : undefined}
              onPress={props.canTakeDs(s) && props.onDsPress ? (e) => props.onDsPress!(s, e) : undefined}
              spawn={spawnOf(s)}
            />
          </group>
        );
      })}
      <Talon count={view.talonCount} material={material} can={props.canMainDraw} onClick={props.onTalon} tall={tall} />
      <Adulap tile={view.faceUp} material={material} can={props.canTakeAdulap} onClick={props.onAdulap} {...adulapPos(view.talonCount, tall)} />
    </Canvas>
  );
}

export function SceneFallback(props: { children: ReactNode }) {
  return <div className="scene3d-fallback">{props.children}</div>;
}
