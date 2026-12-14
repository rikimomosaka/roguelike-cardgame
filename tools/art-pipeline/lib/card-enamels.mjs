export const classes = {
  // 下地、陰、地色、明部、反射光。両肩に対の彫金を施す。
  striker: {
    enamel: ['#2a0d0d', '#591013', '#a0221a', '#ed4c29', '#ffab64'],
    motif: [
      '.......gl',
      '.....glg.',
      '...glgg..',
      '.glgg..gl',
      'lgg..glg.',
      'g..glgg..',
      '..lgg....',
    ],
  },
  guardian: {
    enamel: ['#0b1c28', '#113952', '#126187', '#26adcd', '#9ef7fd'],
    motif: [
      'lg..l..gl',
      'lgggggggl',
      'gg.....gg',
      '.gg.l.gg.',
      '.ggggggg.',
      '..gglgg..',
      '....g....',
    ],
  },
  tactician: {
    enamel: ['#192008', '#33430c', '#607416', '#acce36', '#edff94'],
    motif: [
      '....l....',
      '..gl.gl..',
      '.lg.g.gl.',
      'lg.glg.gl',
      '.gg.g.gg.',
      '..gg.gg..',
      '....g....',
    ],
  },
  enhancer: {
    enamel: ['#210f2c', '#422054', '#743394', '#bc6ce8', '#f6bcff'],
    motif: [
      '....l....',
      '.l.glg.l.',
      'lggglgggl',
      '.glglglg.',
      '..gglgg..',
      'gg.glg.gg',
      '....g....',
    ],
  },
  universal: {
    // 明るい地には濃い紋章と角の下地を合わせる。コストの数字は濃い台座に残す。
    paper: '#fff0c8',
    enamel: ['#402416', '#deb566', '#925423', '#ffe5a0', '#fffef0'],
    motif: [
      'llgggg..l',
      'lg.....g.',
      'g....ll..',
      'g...llll.',
      'g....ll..',
      'g..g.....',
      '..g......',
    ],
  },
}

// アーツの上側は y37 から種類枠が内側に張り出す。窓の外に 9×7 で納める。
export function corners(c, { enamel: [base, , mid, bright, shine], motif, paper }) {
  const colors = { l: shine, g: bright }
  for (const flip of [false, true]) {
    const x = flip ? 98 : 5
    for (const y of [30, 91]) {
      c.rect(x, y, x + 8, y + 6, paper ? mid : base)
      c.sprite(x, y, y === 30 ? motif : [...motif].reverse(), colors, { flip })
    }
  }
}
