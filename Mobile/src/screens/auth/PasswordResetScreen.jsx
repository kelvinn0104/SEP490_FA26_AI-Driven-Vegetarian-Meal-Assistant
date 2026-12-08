import React, { useEffect, useRef, useState } from 'react';
import { Keyboard, Pressable, Text } from 'react-native';
import { Eye, EyeOff } from 'lucide-react-native';
import { useMutation } from '@tanstack/react-query';
import { authService } from '../../api/services/authService';
import { useAuthStore } from '../../store/useAuthStore';
import { Button } from '../../components/ui/Button';
import { Field, Notice, ui } from '../../components/ui/Kit';
import { AuthLayout } from './AuthLayout';
import { emailChallenge } from '../../styles/content.mjs';
import { c } from '../../styles/theme';

export function PasswordResetScreen({ navigation, route }) {
  const [email, setEmail] = useState(route.params?.email ?? '');
  const [challenge, setChallenge] = useState(null);
  const [otp, setOtp] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [showPwd, setShowPwd] = useState(false);
  const [now, setNow] = useState(Date.now());
  const [retryAt, setRetryAt] = useState(0);
  const passwordRef = useRef(null);
  const confirmRef = useRef(null);
  const clearVerification = useAuthStore(state => state.clearVerification);
  const address = email.trim().toLowerCase();
  const validEmail = /^[^\s@]+@[^\s@]+$/.test(address);
  const mismatch = !!confirm && confirm !== password;
  const cooldown = Math.max(0, Math.ceil((Math.max(challenge?.resendAt ?? 0, retryAt) - now) / 1000));
  const expired = challenge?.expiresAt != null && challenge.expiresAt <= now;

  useEffect(() => {
    if (!challenge && !retryAt) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [challenge, retryAt]);

  const send = useMutation({
    mutationFn: () => authService.forgotPassword(challenge?.email ?? address),
    onSuccess: response => {
      const at = Date.now();
      setNow(at);
      setChallenge(emailChallenge(address, response, at));
      setRetryAt(0);
      setOtp('');
    },
    onError: error => {
      if (error.status === 429 && error.retryAfterSeconds > 0) {
        setNow(Date.now());
        setRetryAt(Date.now() + error.retryAfterSeconds * 1000);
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
  const canReset = !busy && !expired && otp.length === 6 && password.length >= 8 && confirm === password;

  const submitSend = () => {
    if (busy || !validEmail) return;
    Keyboard.dismiss();
    send.mutate();
  };

  const submitReset = () => {
    if (!canReset) return;
    Keyboard.dismiss();
    send.reset();
    reset.mutate();
  };

  return (
    <AuthLayout navigation={navigation} title="Đặt lại mật khẩu" error={reset.error?.message || send.error?.message}>
      {challenge ? (
        <>
          <Text selectable style={ui.label}>{challenge.email}</Text>
          {expired ? <Notice warning>Mã đã hết hạn. Gửi lại mã để tiếp tục.</Notice>
            : <Text style={ui.small}>Nếu email đã đăng ký, mã đặt lại sẽ được gửi tới hộp thư.</Text>}
          <Field
            label="Mã đặt lại mật khẩu"
            placeholder="6 chữ số"
            inputMode="numeric"
            autoComplete="one-time-code"
            returnKeyType="next"
            submitBehavior="submit"
            onSubmitEditing={() => passwordRef.current?.focus()}
            value={otp}
            onChangeText={value => setOtp(value.replace(/\D/g, '').slice(0, 6))}
            editable={!busy}
          />
          <Field
            ref={passwordRef}
            label="Mật khẩu mới"
            placeholder="Ít nhất 8 ký tự"
            autoComplete="new-password"
            autoCapitalize="none"
            returnKeyType="next"
            submitBehavior="submit"
            onSubmitEditing={() => confirmRef.current?.focus()}
            secureTextEntry={!showPwd}
            value={password}
            onChangeText={setPassword}
            editable={!busy}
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
          <Field
            ref={confirmRef}
            label="Xác nhận mật khẩu mới"
            placeholder="Nhập lại mật khẩu mới"
            error={mismatch ? 'Mật khẩu xác nhận chưa khớp.' : undefined}
            autoComplete="new-password"
            autoCapitalize="none"
            returnKeyType="go"
            onSubmitEditing={submitReset}
            secureTextEntry={!showPwd}
            value={confirm}
            onChangeText={setConfirm}
            editable={!busy}
          />
          <Button
            title="Lưu mật khẩu mới"
            loading={reset.isPending}
            disabled={!canReset}
            onPress={submitReset}
          />
          <Button
            title={cooldown ? 'Gửi lại sau ' + cooldown + ' giây' : 'Gửi lại mã'}
            variant="outline"
            loading={send.isPending}
            disabled={busy || cooldown > 0}
            onPress={() => {
              Keyboard.dismiss();
              reset.reset();
              send.mutate();
            }}
          />
        </>
      ) : (
        <>
          <Field
            label="Email"
            placeholder="ban@email.com"
            autoComplete="email"
            autoCorrect={false}
            inputMode="email"
            autoCapitalize="none"
            returnKeyType="send"
            onSubmitEditing={submitSend}
            value={email}
            onChangeText={setEmail}
            editable={!busy}
          />
          <Button
            title="Gửi mã đặt lại"
            loading={send.isPending}
            disabled={busy || !validEmail}
            onPress={submitSend}
          />
        </>
      )}
      <Button title="Về đăng nhập" variant="ghost" disabled={busy} onPress={navigation.goBack} />
    </AuthLayout>
  );
}
