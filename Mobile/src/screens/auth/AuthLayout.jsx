import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Notice, Page, ui } from '../../components/ui/Kit';
import { c, type } from '../../styles/theme';

export function AuthLayout({ navigation, title, detail, step, error, children, footer }) {
  return (
    <Page title="VeggieAI" back={navigation.goBack} keyboard contentStyle={s.content}>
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
  content: { maxWidth: 460 },
  heading: { gap: 4, paddingTop: 8 },
  form: { gap: 12 },
  title: { ...type.display, color: c.ink },
});
