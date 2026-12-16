function rgba(hex: string, alpha = 1): number[] {
  const value = parseInt(hex.replace('#', ''), 16);

  return [((value >> 16) & 255) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255, alpha];
}

function keys(values: { t: number; s: number[] }[]) {
  return {
    a: 1,
    k: values.map((item, index) =>
      index === values.length - 1
        ? { t: item.t, s: item.s }
        : {
            t: item.t,
            s: item.s,
            i: { x: item.s.map(() => 0.4), y: item.s.map(() => 1) },
            o: { x: item.s.map(() => 0.6), y: item.s.map(() => 0) },
          },
    ),
  };
}

function constant(value: number | number[]) {
  return { a: 0, k: value };
}

function transform(overrides: Record<string, unknown> = {}) {
  return {
    o: constant(100),
    r: constant(0),
    p: constant([0, 0, 0]),
    a: constant([0, 0, 0]),
    s: constant([100, 100, 100]),
    ...overrides,
  };
}

function ellipse(size: number[], position: number[] = [0, 0]) {
  return { ty: 'el', d: 1, s: constant(size), p: constant(position), nm: 'Ellipse' };
}

function rectangle(size: number[], position: number[] = [0, 0], radius = 0) {
  return { ty: 'rc', d: 1, s: constant(size), p: constant(position), r: constant(radius), nm: 'Rectangle' };
}

function path(vertices: number[][]) {
  return {
    ty: 'sh',
    nm: 'Path',
    ks: {
      a: 0,
      k: {
        i: vertices.map(() => [0, 0]),
        o: vertices.map(() => [0, 0]),
        v: vertices,
        c: false,
      },
    },
  };
}

function fill(hex: string, alpha = 1) {
  return { ty: 'fl', c: constant(rgba(hex, alpha)), o: constant(100), r: 1, bm: 0, nm: 'Fill' };
}

function stroke(hex: string, width: number, alpha = 1) {
  return {
    ty: 'st',
    c: constant(rgba(hex, alpha)),
    o: constant(100),
    w: constant(width),
    lc: 2,
    lj: 2,
    bm: 0,
    nm: 'Stroke',
  };
}

function group(items: unknown[]) {
  return {
    ty: 'gr',
    nm: 'Group',
    it: [
      ...items,
      {
        ty: 'tr',
        p: constant([0, 0]),
        a: constant([0, 0]),
        s: constant([100, 100]),
        r: constant(0),
        o: constant(100),
        sk: constant(0),
        sa: constant(0),
        nm: 'Transform',
      },
    ],
  };
}

function shapeLayer(
  ind: number,
  name: string,
  shapes: unknown[],
  ks: Record<string, unknown>,
  outPoint = 120,
) {
  return {
    ddd: 0,
    ind,
    ty: 4,
    nm: name,
    sr: 1,
    ks: transform(ks),
    ao: 0,
    shapes,
    ip: 0,
    op: outPoint,
    st: 0,
    bm: 0,
  };
}

function animation(name: string, width: number, height: number, layers: unknown[]) {
  return {
    v: '5.12.2',
    fr: 60,
    ip: 0,
    op: 120,
    w: width,
    h: height,
    nm: name,
    ddd: 0,
    assets: [],
    layers,
  };
}

export const heroAnimation = animation('Data Pulse', 320, 320, [
  shapeLayer(
    1,
    'Backdrop',
    [group([ellipse([238, 238]), fill('#F3F8F4')])],
    { p: constant([160, 160, 0]), o: constant(100) },
  ),
  shapeLayer(
    2,
    'Pulse Ring',
    [group([ellipse([150, 150]), stroke('#166534', 3)])],
    {
      p: constant([160, 160, 0]),
      s: keys([
        { t: 0, s: [72, 72, 100] },
        { t: 60, s: [142, 142, 100] },
        { t: 120, s: [72, 72, 100] },
      ]),
      o: keys([
        { t: 0, s: [55] },
        { t: 60, s: [8] },
        { t: 120, s: [55] },
      ]),
    },
  ),
  shapeLayer(
    3,
    'Pulse Ring Outer',
    [group([ellipse([210, 210]), stroke('#15803D', 2)])],
    {
      p: constant([160, 160, 0]),
      s: keys([
        { t: 0, s: [118, 118, 100] },
        { t: 60, s: [76, 76, 100] },
        { t: 120, s: [118, 118, 100] },
      ]),
      o: keys([
        { t: 0, s: [35] },
        { t: 60, s: [4] },
        { t: 120, s: [35] },
      ]),
    },
  ),
  shapeLayer(
    4,
    'Dashboard Card',
    [group([rectangle([172, 120], [0, 0], 22), fill('#FFFFFF'), stroke('#C7D8CC', 2)])],
    {
      p: constant([160, 160, 0]),
      s: keys([
        { t: 0, s: [100, 100, 100] },
        { t: 60, s: [103, 103, 100] },
        { t: 120, s: [100, 100, 100] },
      ]),
    },
  ),
  shapeLayer(
    5,
    'Bar 1',
    [group([rectangle([18, 64], [0, 0], 6), fill('#166534')])],
    {
      p: constant([130, 164, 0]),
      s: keys([
        { t: 0, s: [100, 42, 100] },
        { t: 36, s: [100, 100, 100] },
        { t: 78, s: [100, 68, 100] },
        { t: 120, s: [100, 42, 100] },
      ]),
    },
  ),
  shapeLayer(
    6,
    'Bar 2',
    [group([rectangle([18, 64], [0, 0], 6), fill('#15803D')])],
    {
      p: constant([160, 158, 0]),
      s: keys([
        { t: 0, s: [100, 70, 100] },
        { t: 48, s: [100, 104, 100] },
        { t: 90, s: [100, 58, 100] },
        { t: 120, s: [100, 70, 100] },
      ]),
    },
  ),
  shapeLayer(
    7,
    'Bar 3',
    [group([rectangle([18, 64], [0, 0], 6), fill('#9B4500')])],
    {
      p: constant([190, 165, 0]),
      s: keys([
        { t: 0, s: [100, 36, 100] },
        { t: 60, s: [100, 88, 100] },
        { t: 100, s: [100, 52, 100] },
        { t: 120, s: [100, 36, 100] },
      ]),
    },
  ),
  shapeLayer(
    8,
    'Floating Dot Green',
    [group([ellipse([18, 18]), fill('#166534')])],
    {
      p: keys([
        { t: 0, s: [56, 78, 0] },
        { t: 60, s: [56, 60, 0] },
        { t: 120, s: [56, 78, 0] },
      ]),
    },
  ),
  shapeLayer(
    9,
    'Floating Dot Ochre',
    [group([ellipse([14, 14]), fill('#9B4500')])],
    {
      p: keys([
        { t: 0, s: [264, 92, 0] },
        { t: 60, s: [264, 110, 0] },
        { t: 120, s: [264, 92, 0] },
      ]),
    },
  ),
  shapeLayer(
    10,
    'Floating Dot Soft Green',
    [group([ellipse([12, 12]), fill('#86EFAC')])],
    {
      p: keys([
        { t: 0, s: [212, 252, 0] },
        { t: 60, s: [212, 236, 0] },
        { t: 120, s: [212, 252, 0] },
      ]),
    },
  ),
]);

export const workflowAnimation = animation('Workflow', 360, 180, [
  shapeLayer(
    1,
    'Connector',
    [group([rectangle([210, 4], [0, 0], 2), fill('#D2E2D6')])],
    { p: constant([180, 96, 0]) },
  ),
  shapeLayer(
    2,
    'Node One',
    [group([rectangle([66, 66], [0, 0], 18), fill('#FFFFFF'), stroke('#C7D8CC', 2)])],
    {
      p: constant([70, 90, 0]),
      s: keys([
        { t: 0, s: [108, 108, 100] },
        { t: 28, s: [96, 96, 100] },
        { t: 92, s: [96, 96, 100] },
        { t: 120, s: [108, 108, 100] },
      ]),
    },
  ),
  shapeLayer(
    3,
    'Node One Dot',
    [group([ellipse([22, 22]), fill('#166534')])],
    { p: constant([70, 90, 0]) },
  ),
  shapeLayer(
    4,
    'Node Two',
    [group([rectangle([66, 66], [0, 0], 18), fill('#FFFFFF'), stroke('#C7D8CC', 2)])],
    {
      p: constant([180, 90, 0]),
      s: keys([
        { t: 0, s: [96, 96, 100] },
        { t: 38, s: [108, 108, 100] },
        { t: 62, s: [96, 96, 100] },
        { t: 120, s: [96, 96, 100] },
      ]),
    },
  ),
  shapeLayer(
    5,
    'Node Two Dot',
    [group([ellipse([22, 22]), fill('#9B4500')])],
    { p: constant([180, 90, 0]) },
  ),
  shapeLayer(
    6,
    'Node Three',
    [group([rectangle([66, 66], [0, 0], 18), fill('#FFFFFF'), stroke('#C7D8CC', 2)])],
    {
      p: constant([290, 90, 0]),
      s: keys([
        { t: 0, s: [96, 96, 100] },
        { t: 70, s: [96, 96, 100] },
        { t: 98, s: [108, 108, 100] },
        { t: 120, s: [96, 96, 100] },
      ]),
    },
  ),
  shapeLayer(
    7,
    'Node Three Dot',
    [group([ellipse([22, 22]), fill('#166534')])],
    { p: constant([290, 90, 0]) },
  ),
  shapeLayer(
    8,
    'Moving Dot',
    [group([ellipse([14, 14]), fill('#15803D')])],
    {
      p: keys([
        { t: 0, s: [70, 90, 0] },
        { t: 40, s: [180, 90, 0] },
        { t: 80, s: [290, 90, 0] },
        { t: 120, s: [70, 90, 0] },
      ]),
    },
  ),
]);

export const trustBadgeAnimation = animation('Trust Badge', 220, 180, [
  shapeLayer(
    1,
    'Outer Pulse',
    [group([ellipse([132, 132]), stroke('#15803D', 2)])],
    {
      p: constant([110, 90, 0]),
      s: keys([
        { t: 0, s: [72, 72, 100] },
        { t: 60, s: [138, 138, 100] },
        { t: 120, s: [72, 72, 100] },
      ]),
      o: keys([
        { t: 0, s: [45] },
        { t: 60, s: [4] },
        { t: 120, s: [45] },
      ]),
    },
  ),
  shapeLayer(
    2,
    'Inner Pulse',
    [group([ellipse([104, 104]), stroke('#166534', 3)])],
    {
      p: constant([110, 90, 0]),
      s: keys([
        { t: 0, s: [90, 90, 100] },
        { t: 60, s: [118, 118, 100] },
        { t: 120, s: [90, 90, 100] },
      ]),
      o: keys([
        { t: 0, s: [60] },
        { t: 60, s: [12] },
        { t: 120, s: [60] },
      ]),
    },
  ),
  shapeLayer(
    3,
    'Badge',
    [group([ellipse([78, 78]), fill('#166534')])],
    {
      p: constant([110, 90, 0]),
      s: keys([
        { t: 0, s: [96, 96, 100] },
        { t: 60, s: [104, 104, 100] },
        { t: 120, s: [96, 96, 100] },
      ]),
    },
  ),
  shapeLayer(
    4,
    'Check Mark',
    [group([path([[-19, 0], [-5, 14], [21, -16]]), stroke('#FFFFFF', 7)])],
    { p: constant([110, 90, 0]) },
  ),
  shapeLayer(
    5,
    'Dot Ochre',
    [group([ellipse([12, 12]), fill('#9B4500')])],
    {
      p: keys([
        { t: 0, s: [24, 42, 0] },
        { t: 60, s: [24, 32, 0] },
        { t: 120, s: [24, 42, 0] },
      ]),
    },
  ),
  shapeLayer(
    6,
    'Dot Soft Green',
    [group([ellipse([14, 14]), fill('#86EFAC')])],
    {
      p: keys([
        { t: 0, s: [194, 38, 0] },
        { t: 60, s: [194, 48, 0] },
        { t: 120, s: [194, 38, 0] },
      ]),
    },
  ),
  shapeLayer(
    7,
    'Dot Light Green',
    [group([ellipse([12, 12]), fill('#DCFCE7')])],
    {
      p: keys([
        { t: 0, s: [198, 146, 0] },
        { t: 60, s: [198, 136, 0] },
        { t: 120, s: [198, 146, 0] },
      ]),
    },
  ),
  shapeLayer(
    8,
    'Dot Green',
    [group([ellipse([10, 10]), fill('#15803D')])],
    {
      p: keys([
        { t: 0, s: [28, 144, 0] },
        { t: 60, s: [28, 154, 0] },
        { t: 120, s: [28, 144, 0] },
      ]),
    },
  ),
]);

export const loginSecurityAnimation = animation('Login Security', 280, 220, [
  shapeLayer(
    1,
    'Outer Pulse',
    [group([ellipse([150, 150]), stroke('#DCFCE7', 3)])],
    {
      p: constant([140, 110, 0]),
      s: keys([
        { t: 0, s: [68, 68, 100] },
        { t: 60, s: [134, 134, 100] },
        { t: 120, s: [68, 68, 100] },
      ]),
      o: keys([
        { t: 0, s: [55] },
        { t: 60, s: [5] },
        { t: 120, s: [55] },
      ]),
    },
  ),
  shapeLayer(
    2,
    'Inner Pulse',
    [group([ellipse([110, 110]), stroke('#FFFFFF', 4)])],
    {
      p: constant([140, 110, 0]),
      s: keys([
        { t: 0, s: [92, 92, 100] },
        { t: 60, s: [120, 120, 100] },
        { t: 120, s: [92, 92, 100] },
      ]),
      o: keys([
        { t: 0, s: [75] },
        { t: 60, s: [18] },
        { t: 120, s: [75] },
      ]),
    },
  ),
  shapeLayer(
    3,
    'Verified Badge',
    [group([ellipse([94, 94]), fill('#FFFFFF')])],
    {
      p: constant([140, 110, 0]),
      s: keys([
        { t: 0, s: [96, 96, 100] },
        { t: 60, s: [104, 104, 100] },
        { t: 120, s: [96, 96, 100] },
      ]),
    },
  ),
  shapeLayer(
    4,
    'Check Mark',
    [group([path([[-22, 0], [-6, 16], [24, -18]]), stroke('#166534', 8)])],
    { p: constant([140, 110, 0]) },
  ),
  shapeLayer(
    5,
    'Floating Dot Top Left',
    [group([ellipse([14, 14]), fill('#DCFCE7')])],
    {
      p: keys([
        { t: 0, s: [42, 44, 0] },
        { t: 60, s: [42, 56, 0] },
        { t: 120, s: [42, 44, 0] },
      ]),
    },
  ),
  shapeLayer(
    6,
    'Floating Dot Top Right',
    [group([ellipse([16, 16]), fill('#86EFAC')])],
    {
      p: keys([
        { t: 0, s: [236, 48, 0] },
        { t: 60, s: [236, 36, 0] },
        { t: 120, s: [236, 48, 0] },
      ]),
    },
  ),
  shapeLayer(
    7,
    'Floating Dot Bottom Right',
    [group([ellipse([12, 12]), fill('#FFFFFF')])],
    {
      p: keys([
        { t: 0, s: [228, 178, 0] },
        { t: 60, s: [228, 166, 0] },
        { t: 120, s: [228, 178, 0] },
      ]),
    },
  ),
  shapeLayer(
    8,
    'Floating Dot Bottom Left',
    [group([ellipse([10, 10]), fill('#86EFAC')])],
    {
      p: keys([
        { t: 0, s: [50, 172, 0] },
        { t: 60, s: [50, 184, 0] },
        { t: 120, s: [50, 172, 0] },
      ]),
    },
  ),
]);

export const ctaAnimation = animation('Ready to Start', 240, 180, [
  shapeLayer(
    1,
    'Outer Pulse',
    [group([ellipse([130, 130]), stroke('#DCFCE7', 3)])],
    {
      p: constant([120, 90, 0]),
      s: keys([
        { t: 0, s: [80, 80, 100] },
        { t: 60, s: [142, 142, 100] },
        { t: 120, s: [80, 80, 100] },
      ]),
      o: keys([
        { t: 0, s: [60] },
        { t: 60, s: [8] },
        { t: 120, s: [60] },
      ]),
    },
  ),
  shapeLayer(
    2,
    'Inner Pulse',
    [group([ellipse([94, 94]), stroke('#FFFFFF', 4)])],
    {
      p: constant([120, 90, 0]),
      s: keys([
        { t: 0, s: [94, 94, 100] },
        { t: 60, s: [118, 118, 100] },
        { t: 120, s: [94, 94, 100] },
      ]),
      o: keys([
        { t: 0, s: [75] },
        { t: 60, s: [20] },
        { t: 120, s: [75] },
      ]),
    },
  ),
  shapeLayer(
    3,
    'Check Badge',
    [group([ellipse([82, 82]), fill('#FFFFFF')])],
    {
      p: constant([120, 90, 0]),
      s: keys([
        { t: 0, s: [96, 96, 100] },
        { t: 60, s: [104, 104, 100] },
        { t: 120, s: [96, 96, 100] },
      ]),
    },
  ),
  shapeLayer(
    4,
    'Check Mark',
    [group([path([[-22, 0], [-6, 16], [24, -18]]), stroke('#166534', 8)])],
    { p: constant([120, 90, 0]) },
  ),
  shapeLayer(
    31,
    'Spark Left',
    [group([ellipse([10, 10]), fill('#DCFCE7')])],
    {
      p: keys([
        { t: 0, s: [34, 52, 0] },
        { t: 60, s: [34, 42, 0] },
        { t: 120, s: [34, 52, 0] },
      ]),
    },
  ),
  shapeLayer(
    32,
    'Spark Right',
    [group([ellipse([12, 12]), fill('#86EFAC')])],
    {
      p: keys([
        { t: 0, s: [206, 128, 0] },
        { t: 60, s: [206, 140, 0] },
        { t: 120, s: [206, 128, 0] },
      ]),
    },
  ),
]);
