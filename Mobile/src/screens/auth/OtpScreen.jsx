import React, { useEffect, useState } from 'react';
import { Keyboard, StyleSheet, Text, View } from 'react-native';
import { RefreshCw } from 'lucide-react-native';
import { useMutation } from '@tanstack/react-query';
import { AuthLayout } from './AuthLayout';
import { Field, Notice, ui } from '../../components/ui/Kit';
import { Button } from '../../components/ui/Button';
import { authService } from '../../api/services/authService';
import { useAuthStore } from '../../store/useAuthStore';
import { c, font } from '../../styles/theme';

const deadline = seconds => (typeof seconds === 'number' ? Date.now() + seconds * 1000 : null);
const secondsLeft = (due, now) => (due == null ? null : Math.max(0, Math.ceil((due - now) / 1000)));

export function OtpScreen({ route, navigation }) {
  const email = (route.params?.email ?? '').trim().toLowerCase();
  const alreadySent = route.params?.alreadySent;
  const pending = useAuthStore(state => state.pendingVerification);
  const remember = useAuthStore(state => state.rememberVerification);
  const [otp, setOtp] = useState('');
  const [now, setNow] = useState(Date.now());
  const [retryAt, setRetryAt] = useState(null);
  const [info, setInfo] = useState(alreadySent ? 'Dùng mã xác thực gần nhất đã gửi đến hộp thư.' : '');

  const login = useAuthStore(state => state.loginSuccess);
  const saved = pending?.email === email ? pending : null;
  const expiresIn = secondsLeft(saved?.expiresAt, now);
  const cooldown = secondsLeft(Math.max(retryAt || 0, saved?.resendAt || 0), now);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const verify = useMutation({
    mutationFn: async () => login(await authService.verifyCode(email, otp)),
  });

  const resend = useMutation({
    mutationFn: () => authService.resend(email),
    onSuccess: result => {
      setOtp('');
      remember(email, result ?? {});
      setRetryAt(null);
      setNow(Date.now());
      setInfo(
        result?.codeSent === false
          ? 'Dùng mã gần nhất đã gửi đến email của bạn.'
          : 'Đã gửi mã mới. Hãy kiểm tra cả mục Thư rác / Quảng cáo.'
      );
    },
    onError: error => {
      if (error.retryAfterSeconds) setRetryAt(deadline(error.retryAfterSeconds));
    },
  });

  const busy = verify.isPending || resend.isPending;

  function submit() {
    if (!email || busy || otp.length !== 6 || expiresIn === 0) return;
    Keyboard.dismiss();
    resend.reset();
    verify.mutate();
  }

  return (
    <AuthLayout
      navigation={navigation}
      title="Xác thực email"
      detail="Nhập mã 6 chữ số gửi đến email của bạn."
      step="Bước 2 / 2"
      error={verify.error?.message || resend.error?.message}
    >
      <View style={s.otpContent}>
        <Text selectable style={[ui.label, s.email]}>{email}</Text>
        <Field
          label="Mã xác thực 6 số"
          placeholder="000000"
          value={otp}
          onChangeText={value => {
            if (verify.isError) verify.reset();
            setOtp(value.replace(/\D/g, '').slice(0, 6));
          }}
          inputMode="numeric"
          autoComplete="one-time-code"
          textContentType="oneTimeCode"
          editable={!busy}
          returnKeyType="done"
          onSubmitEditing={submit}
          style={s.otpInput}
        />
        {expiresIn != null && (
          <Text style={expiresIn === 0 ? s.expired : ui.small}>
            {expiresIn === 0 ? 'Mã đã hết hạn. Vui lòng gửi lại.' : `Mã còn hiệu lực ${Math.floor(expiresIn / 60)}:${String(expiresIn % 60).padStart(2, '0')}`}
          </Text>
        )}
      </View>

      <Notice success>{info}</Notice>

      <Button
        title="Xác thực email"
        loading={verify.isPending}
        disabled={!email || busy || otp.length !== 6 || expiresIn === 0}
        onPress={submit}
      />

      <Button
        title={cooldown ? `Gửi lại mã sau ${cooldown} giây` : 'Gửi lại mã xác thực'}
        icon={RefreshCw}
        variant="outline"
        loading={resend.isPending}
        disabled={!email || busy || cooldown > 0}
        onPress={() => {
          verify.reset();
          resend.mutate();
        }}
      />
    </AuthLayout>
  );
}

const s = StyleSheet.create({
  otpContent: { gap: 8 },
  email: { color: c.primary, marginBottom: 4 },
  otpInput: { fontFamily: font.bold, fontSize: 23, letterSpacing: 6, textAlign: 'center' },
  expired: { ...ui.small, color: c.error },
});
