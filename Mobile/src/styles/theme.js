import { Platform } from 'react-native';

export const font = {
  // Editorial Serif (Lora) — recipe titles, page headlines, chef identity
  serif: 'Lora_500Medium',
  serifBold: 'Lora_600SemiBold',
  serifItalic: 'Lora_400Regular_Italic',
  // Clean Interface & Tabular Numbers (Be Vietnam Pro)
  regular: 'BeVietnamPro_400Regular',
  medium: 'BeVietnamPro_500Medium',
  semi: 'BeVietnamPro_600SemiBold',
  bold: 'BeVietnamPro_600SemiBold',
};

export const type = {
  display: { fontFamily: font.serifBold, fontSize: 28, lineHeight: 36 },
  screen: { fontFamily: font.semi, fontSize: 20, lineHeight: 28 },
  section: { fontFamily: font.semi, fontSize: 18, lineHeight: 26 },
  item: { fontFamily: font.semi, fontSize: 16, lineHeight: 23 },
  body: { fontFamily: font.regular, fontSize: 15, lineHeight: 23 },
  control: { fontFamily: font.medium, fontSize: 14, lineHeight: 21 },
  caption: { fontFamily: font.regular, fontSize: 13, lineHeight: 19 },
  tab: { fontFamily: font.medium, fontSize: 11, lineHeight: 16 },
};

export const theme = {
  colors: {
    background: '#F6F4ED',
    surface: '#FBFAF5',
    surfaceElevated: '#FFFEFA',
    surfaceMuted: '#EEF0E6',
    surfaceWarm: '#F3E9DB',
    stone: '#E6DEC9',

    ink: '#203B2C',
    inkSoft: '#37493B',
    primary: '#2B543C',
    primaryDark: '#192E23',
    primaryLight: '#E8EFDF',
    primarySoft: '#F0F3E8',
    muted: '#616D5E',
    subtle: '#697568',
    line: '#DDE4D5',
    lineStrong: '#BFCABC',

    terracotta: '#984A31',
    terracottaDark: '#813D27',
    terracottaSoft: '#F4E5DB',
    accent: '#984A31',
    peach: '#F4C9AB',
    peachSoft: '#F6EAE0',

    lime: '#D9ED94',
    limeSoft: '#EAF4C4',
    sage: '#6E8271',

    // Nghệ (Turmeric — Nutrition alerts: B12, Sắt, Đạm & expired notices)
    turmeric: '#B87B20',
    turmericBg: '#F6EBD4',
    amber: '#B87B20',
    amberBg: '#F6EBD4',

    // Bowl & meter tracks
    gaugeTrack: '#ECE9DF',
    gaugeFill: '#C68157',
    gaugeComplete: '#2A6041',

    // Semantic feedback
    success: '#23593A',
    successBg: '#E3EFE6',
    error: '#983628',
    errorBg: '#F9E7E2',
    errorBorder: '#E5C2B8',
    overlay: 'rgba(20, 38, 28, 0.46)',
  },
  radius: {
    xs: 6,
    sm: 10,
    md: 14,
    lg: 20,
    xl: 24,
    pill: 999,
  },
  shadow: {
    card: Platform.select({
      android: { elevation: 1, shadowColor: '#14261C' },
      default: {
        shadowColor: '#14261C',
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.035,
        shadowRadius: 12,
      },
    }),
    float: Platform.select({
      android: { elevation: 4, shadowColor: '#14261C' },
      default: {
        shadowColor: '#14261C',
        shadowOffset: { width: 0, height: 6 },
        shadowOpacity: 0.06,
        shadowRadius: 18,
      },
    }),
  },
};

export const c = theme.colors;
export const r = theme.radius;
export const sh = theme.shadow;

export const mealTones = {
  breakfast: { bg: '#F2E8D2', text: '#7A541E', fill: '#DFB056' },
  lunch: { bg: '#F1E1D6', text: '#874326', fill: '#C46D45' },
  dinner: { bg: '#E1EAE0', text: '#1E4330', fill: '#356849' },
  snack: { bg: '#EAE7D9', text: '#4E5835', fill: '#7B8B52' },
};

// Warm paper tints for Editorial Text-First Recipe Cards (no clip-art!)
export const categoryTones = [
  { bg: '#E7ECE1', accent: '#1E4330', rule: '#C5D1BC' },
  { bg: '#EFE4D8', accent: '#874326', rule: '#DEC7B4' },
  { bg: '#E2E9E6', accent: '#234B46', rule: '#BFD0CA' },
  { bg: '#EEE8D5', accent: '#6B5220', rule: '#D8CCA9' },
];

export const aisleTones = {
  greens: { label: 'Quầy rau lá & rau thơm', color: '#2D5A3C', bg: '#E4EDE4' },
  produce: { label: 'Quầy củ quả & trái cây', color: '#A4532F', bg: '#F2E4DB' },
  protein: { label: 'Quầy đậu, hạt & đạm chay', color: '#8A6928', bg: '#F2EAD6' },
  mushroom: { label: 'Quầy nấm tươi & khô', color: '#634D3E', bg: '#ECE5DF' },
  pantry: { label: 'Quầy gia vị & đồ khô', color: '#4B564E', bg: '#E6E8E4' },
};
