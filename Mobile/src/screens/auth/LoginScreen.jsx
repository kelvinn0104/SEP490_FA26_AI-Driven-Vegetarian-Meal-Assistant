import React, { useEffect, useRef, useState } from 'react';
import { Keyboard, Pressable, StyleSheet, Text, View } from 'react-native';
import { Eye, EyeOff, MailCheck } from 'lucide-react-native';
import { useMutation } from '@tanstack/react-query';
import { AuthLayout } from './AuthLayout';
import { Field, Notice } from '../../components/ui/Kit';
import { Button } from '../../components/ui/Button';
import { authService } from '../../api/services/authService';
import { useAuthStore } from '../../store/useAuthStore';
import { c, font, type } from '../../styles/theme';

export function LoginScreen({ navigation, route }) {
  const [email, setEmail] = useState(route.params?.email || '');
  const [password, setPassword] = useState('');
  const passwordRef = useRef(null);
  const [showPwd, setShowPwd] = useState(false);

  useEffect(() => {
    if (route.params?.email && route.params?.passwordUpdated) {
      setEmail(route.params.email);
      setPassword('');
    }
  }, [route.params?.email, route.params?.passwordUpdated]);

  const notice = useAuthStore(state => state.notice);
  const pending = useAuthStore(state => state.pendingVerification);
  const remember = useAuthStore(state => state.rememberVerification);
  const login = useAuthStore(state => state.loginSuccess);
  const address = email.trim().toLowerCase();
  const canSubmit = /^[^\s@]+@[^\s@]+$/.test(address) && !!password;

  const mutation = useMutation({
    mutationFn: async () => login(await authService.login(address, password)),
    onError: error => {
      if (
        error.status === 403 &&
        (JSON.stringify(error.data).includes('EMAIL_NOT_VERIFIED') || /chưa xác thực/i.test(error.message))
      ) {
        if (pending?.email !== address) remember(address);
        navigation.navigate('OtpVerify', { email: address });
      }
    },
  });

  return (
    <AuthLayout
      navigation={navigation}
      title="Đăng nhập"
      error={mutation.error?.message || notice}
    >
      <Field
        label="Email"
        placeholder="ban@email.com"
        autoComplete="email"
        autoCorrect={false}
        returnKeyType="next"
        submitBehavior="submit"
        onSubmitEditing={() => passwordRef.current?.focus()}
        autoCapitalize="none"
        keyboardType="email-address"
        value={email}
        editable={!mutation.isPending}
        onChangeText={setEmail}
      />
      <Field
        label="Mật khẩu"
        placeholder="Nhập mật khẩu"
        ref={passwordRef}
        autoComplete="current-password"
        autoCapitalize="none"
        returnKeyType="go"
        onSubmitEditing={() => {
          if (canSubmit && !mutation.isPending) {
            Keyboard.dismiss();
            mutation.mutate();
          }
        }}
        secureTextEntry={!showPwd}
        editable={!mutation.isPending}
        value={password}
        onChangeText={value => {
          setPassword(value);
          if (route.params?.passwordUpdated) navigation.setParams({ passwordUpdated: undefined });
        }}
        rightAction={
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={showPwd ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
            style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}
            onPress={() => setShowPwd(value => !value)}
          >
            {showPwd ? <EyeOff size={19} color={c.muted} /> : <Eye size={19} color={c.muted} />}
          </Pressable>
        }
      />
      {route.params?.passwordUpdated && <Notice success>Đã đặt lại mật khẩu. Đăng nhập bằng mật khẩu mới.</Notice>}
      <Button
        title="Đăng nhập"
        loading={mutation.isPending}
        disabled={!canSubmit}
        onPress={() => {
          Keyboard.dismiss();
          mutation.mutate();
        }}
      />
      <View style={s.links}>
        {[
          ['Quên mật khẩu?', () => navigation.navigate('PasswordReset', { email: address })],
          ['Tạo tài khoản', () => navigation.navigate('Register')],
        ].map(([label, onPress]) => (
          <Pressable key={label} accessibilityRole="button" accessibilityLabel={label}
            accessibilityState={{ disabled: mutation.isPending }} disabled={mutation.isPending}
            onPress={onPress} style={({ pressed }) => [s.link, (pressed || mutation.isPending) && s.muted]}>
            <Text style={s.linkText}>{label}</Text>
          </Pressable>
        ))}
      </View>
      {pending?.email ? (
        <Button
          title="Tiếp tục xác thực email"
          icon={MailCheck}
          variant="secondary"
          disabled={mutation.isPending}
          onPress={() => navigation.navigate('OtpVerify', { email: pending.email })}
        />
      ) : null}
    </AuthLayout>
  );
}

const s = StyleSheet.create({
  links: { flexDirection: 'row', alignItems: 'stretch', gap: 8 },
  link: { flex: 1, minHeight: 48, justifyContent: 'center', paddingVertical: 6 },
  linkText: { ...type.caption, textAlign: 'center', fontFamily: font.semi, color: c.terracotta },
  muted: { opacity: 0.45 },
});
