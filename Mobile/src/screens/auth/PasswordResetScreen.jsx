import React, { useEffect, useState } from 'react';
import { Text } from 'react-native';
import { useMutation } from '@tanstack/react-query';
import { authService } from '../../api/services/authService';
import { useAuthStore } from '../../store/useAuthStore';
import { Button } from '../../components/ui/Button';
import { Field, Notice, ui } from '../../components/ui/Kit';
import { AuthLayout } from './AuthLayout';

export function PasswordResetScreen({ navigation, route }) {
  const [email, setEmail] = useState(route.params?.email ?? '');
  const [challenge, setChallenge] = useState(null);
  const [otp, setOtp] = useState('');
  const [password, setPassword] = useState('');
  const [now, setNow] = useState(Date.now());
  const clearVerification = useAuthStore(state => state.clearVerification);
  const address = email.trim().toLowerCase();
  const cooldown = challenge ? Math.max(0, Math.ceil((challenge.resendAt - now) / 1000)) : 0;
  const expired = challenge?.expiresAt != null && challenge.expiresAt <= now;

  useEffect(() => {
    if (!challenge) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [challenge]);

  const send = useMutation({
    mutationFn: () => authService.forgotPassword(challenge?.email ?? address),
    onSuccess: response => {
      const at = Date.now();
      setNow(at);
      setChallenge({
        email: response?.email || address,
        resendAt: at + (response?.resendAfterSeconds ?? 60) * 1000,
        expiresAt: typeof response?.expiresInSeconds === 'number' ? at + response.expiresInSeconds * 1000 : null,
      });
      setOtp('');
    },
    onError: error => {
      if (error.status === 429 && error.retryAfterSeconds > 0 && challenge) {
        setNow(Date.now());
        setChallenge({ ...challenge, resendAt: Date.now() + error.retryAfterSeconds * 1000 });
      }
    },
  });
  const reset = useMutation({
    mutationFn: () => authService.resetPassword(challenge.email, otp, password),
    onSuccess: () => {
      clearVerification(challenge.email);
      navigation.popTo('Login', { email: challenge.email, passwordUpdated: true });
    },
  });
  const busy = send.isPending || reset.isPending;

  return (
    <AuthLayout navigation={navigation} title="Đặt lại mật khẩu" error={reset.error?.message || send.error?.message}>
      {challenge ? (
        <>
          <Text selectable style={ui.label}>{challenge.email}</Text>
          {expired ? <Notice warning>Mã đã hết hạn. Gửi lại mã để tiếp tục.</Notice>
            : <Text style={ui.small}>Nếu email đã đăng ký, mã đặt lại sẽ được gửi tới hộp thư.</Text>}
          <Field label="Mã đặt lại mật khẩu" placeholder="6 chữ số" inputMode="numeric" autoComplete="one-time-code"
            value={otp} onChangeText={value => setOtp(value.replace(/\D/g, '').slice(0, 6))} editable={!busy} />
          <Field label="Mật khẩu mới" placeholder="Ít nhất 8 ký tự" autoComplete="new-password" autoCapitalize="none"
            secureTextEntry value={password} onChangeText={setPassword} editable={!busy} />
          <Button title="Lưu mật khẩu mới" loading={reset.isPending}
            disabled={busy || expired || otp.length !== 6 || password.length < 8}
            onPress={() => { send.reset(); reset.mutate(); }} />
          <Button title={cooldown ? 'Gửi lại sau ' + cooldown + ' giây' : 'Gửi lại mã'} variant="outline"
            loading={send.isPending} disabled={busy || cooldown > 0}
            onPress={() => { reset.reset(); send.mutate(); }} />
        </>
      ) : (
        <>
          <Field label="Email" placeholder="ban@email.com" autoComplete="email" inputMode="email" autoCapitalize="none"
            value={email} onChangeText={setEmail} editable={!busy} />
          <Button title="Gửi mã đặt lại" loading={send.isPending} disabled={busy || !/^[^\s@]+@[^\s@]+$/.test(address)}
            onPress={() => send.mutate()} />
        </>
      )}
      <Button title="Về đăng nhập" variant="ghost" disabled={busy} onPress={navigation.goBack} />
    </AuthLayout>
  );
}
