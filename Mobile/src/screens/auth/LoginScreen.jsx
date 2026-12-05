import React, { useRef, useState } from 'react';
import { Pressable } from 'react-native';
import { Eye, EyeOff, MailCheck } from 'lucide-react-native';
import { useMutation } from '@tanstack/react-query';
import { AuthLayout } from './AuthLayout';
import { Field } from '../../components/ui/Kit';
import { Button } from '../../components/ui/Button';
import { authService } from '../../api/services/authService';
import { useAuthStore } from '../../store/useAuthStore';
import { c } from '../../styles/theme';

export function LoginScreen({ navigation }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const passwordRef = useRef(null);
  const [showPwd, setShowPwd] = useState(false);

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
        onSubmitEditing={() => passwordRef.current?.focus()}
        autoCapitalize="none"
        keyboardType="email-address"
        value={email}
        onChangeText={setEmail}
      />
      <Field
        label="Mật khẩu"
        placeholder="Nhập mật khẩu"
        ref={passwordRef}
        autoComplete="current-password"
        autoCapitalize="none"
        returnKeyType="go"
        onSubmitEditing={() => { if (canSubmit && !mutation.isPending) mutation.mutate(); }}
        secureTextEntry={!showPwd}
        value={password}
        onChangeText={setPassword}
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
      <Button
        title="Đăng nhập"
        loading={mutation.isPending}
        disabled={!canSubmit}
        onPress={() => mutation.mutate()}
      />
      <Button
        title="Chưa có tài khoản? Đăng ký"
        variant="ghost"
        onPress={() => navigation.navigate('Register')}
      />
      {pending?.email ? (
        <Button
          title="Tiếp tục xác thực email"
          icon={MailCheck}
          variant="secondary"
          onPress={() => navigation.navigate('OtpVerify', { email: pending.email })}
        />
      ) : null}
    </AuthLayout>
  );
}
