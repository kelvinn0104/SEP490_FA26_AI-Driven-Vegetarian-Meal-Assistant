import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Notice, Page, ui } from '../../components/ui/Kit';
import { c, font } from '../../styles/theme';

export function AuthLayout({ navigation, title, detail, step, error, children, footer }) {
  return (
    <Page title="VeggieAI" back={navigation.goBack} keyboard>
      <View style={s.heading}>
        {step ? <Text style={ui.small}>{step}</Text> : null}
        <Text accessibilityRole="header" style={s.title}>
          {title}
        </Text>
        {detail ? <Text style={ui.body}>{detail}</Text> : null}
      </View>

      <Notice error>{error}</Notice>
      <View style={s.form}>{children}</View>
      {footer}
    </Page>
  );
}

const s = StyleSheet.create({
  heading: { gap: 5, paddingTop: 8, paddingBottom: 2 },
  form: { gap: 12 },
  title: {
    fontFamily: font.serifBold,
    fontSize: 28,
    lineHeight: 36,
    color: c.ink,
    letterSpacing: -0.3,
    includeFontPadding: false,
  },
});
