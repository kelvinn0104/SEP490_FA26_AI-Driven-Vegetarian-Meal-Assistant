import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { c, font } from '../../styles/theme';

function RichText({ text, style, accessibilityLabel }) {
  const parts = String(text ?? '').split(/(\*\*[^*]+\*\*)/g);
  return (
    <Text accessibilityLabel={accessibilityLabel} style={[s.body, style]}>
      {parts.map((part, index) =>
        part.startsWith('**') && part.endsWith('**') ? (
          <Text key={index} style={s.bold}>
            {part.slice(2, -2)}
          </Text>
        ) : (
          part
        )
      )}
    </Text>
  );
}

function tableCells(line) {
  return line.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map(cell => cell.trim());
}

function readableBlocks(content) {
  const lines = String(content ?? '').trim().split(/\r?\n/);
  const blocks = [];
  for (let i = 0; i < lines.length; i++) {
    const header = lines[i].includes('|') ? tableCells(lines[i]) : [];
    const separator = header.length > 1 && lines[i + 1]?.includes('|') ? tableCells(lines[i + 1]) : [];
    if (separator.length !== header.length || !separator.length || !separator.every(cell => /^:?-{3,}:?$/.test(cell))) {
      blocks.push(lines[i]);
      continue;
    }
    const rows = [];
    i++;
    while (lines[i + 1]?.includes('|')) {
      const row = tableCells(lines[i + 1]);
      if (row.length !== header.length) break;
      rows.push(row);
      i++;
    }
    blocks.push({ header, rows });
  }
  return blocks;
}

export function Readable({ content, style }) {
  return (
    <View style={s.wrap}>
      {readableBlocks(content).map((rawLine, index) => {
        if (typeof rawLine !== 'string') {
          return (
            <View key={index} style={s.table}>
              {rawLine.rows.map((row, rowIndex) => (
                <View key={rowIndex} style={s.tableRow}>
                  {row[0] ? <RichText text={row[0]} style={[style, s.tableLead]}
                    accessibilityLabel={rawLine.header[0] ? rawLine.header[0] + ': ' + row[0] : undefined} /> : null}
                  {row.slice(1).map((value, column) => value ? (
                    <View key={column} style={s.tableCell}>
                      {rawLine.header[column + 1] ? <RichText text={rawLine.header[column + 1]} style={s.tableLabel} /> : null}
                      <View style={s.fill}><RichText text={value} style={style} /></View>
                    </View>
                  ) : null)}
                </View>
              ))}
            </View>
          );
        }
        const line = rawLine.trim();
        if (!line) return <View key={index} style={s.spacer} />;

        if (/^#{1,6}\s+/.test(line)) {
          return (
            <RichText
              key={index}
              text={line.replace(/^#{1,6}\s+/, '')}
              style={[s.heading, style]}
            />
          );
        }

        const numbered = line.match(/^(\d+)[.)]\s+(.*)$/);
        if (numbered) {
          return (
            <View key={index} style={s.listRow}>
              <View style={s.numBadge}>
                <Text style={s.numText}>{numbered[1]}</Text>
              </View>
              <View style={s.fill}>
                <RichText text={numbered[2]} style={style} />
              </View>
            </View>
          );
        }

        if (/^[-*•]\s+/.test(line)) {
          return (
            <View key={index} style={s.listRow}>
              <View style={s.dot} />
              <View style={s.fill}>
                <RichText text={line.replace(/^[-*•]\s+/, '')} style={style} />
              </View>
            </View>
          );
        }

        return <RichText key={index} text={line} style={style} />;
      })}
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { gap: 7, minWidth: 0 },
  table: { gap: 8 },
  tableRow: { gap: 6, minWidth: 0, padding: 12, borderRadius: 12, backgroundColor: c.primarySoft },
  tableLead: { fontFamily: font.semi },
  tableCell: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, minWidth: 0 },
  tableLabel: { width: '37%', fontFamily: font.medium, fontSize: 13, color: c.primary },
  spacer: { height: 4 },
  fill: { flex: 1, minWidth: 0 },
  body: {
    fontFamily: font.regular,
    fontSize: 15,
    lineHeight: 23,
    color: c.ink,
    includeFontPadding: false,
  },
  bold: {
    fontFamily: font.semi,
    color: c.ink,
  },
  heading: {
    fontFamily: font.serifBold,
    fontSize: 18,
    lineHeight: 25,
    color: c.ink,
    marginTop: 6,
    includeFontPadding: false,
  },
  listRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  dot: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
    backgroundColor: c.terracotta,
    marginTop: 9,
  },
  numBadge: {
    minWidth: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: c.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
    paddingHorizontal: 5,
  },
  numText: {
    fontFamily: font.semi,
    fontSize: 11.5,
    color: c.ink,
    fontVariant: ['tabular-nums'],
    includeFontPadding: false,
  },
});
