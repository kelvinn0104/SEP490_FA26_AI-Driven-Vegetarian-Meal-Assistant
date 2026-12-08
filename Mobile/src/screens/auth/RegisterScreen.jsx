import React, { useRef, useState } from 'react';
import { Keyboard, Pressable } from 'react-native';
import { Eye, EyeOff } from 'lucide-react-native';
import { useMutation } from '@tanstack/react-query';
import { AuthLayout } from './AuthLayout';
import { Field } from '../../components/ui/Kit';
import { Button } from '../../components/ui/Button';
import { authService } from '../../api/services/authService';
import { useAuthStore } from '../../store/useAuthStore';
import { c } from '../../styles/theme';

export function RegisterScreen({ navigation }) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [showPwd, setShowPwd] = useState(false);
  const emailRef = useRef(null);
  const passwordRef = useRef(null);
  const confirmRef = useRef(null);
  const address = email.trim().toLowerCase();
  const mismatch = !!confirm && confirm !== password;
  const canSubmit = name.trim().length >= 2 && /^[^\s@]+@[^\s@]+$/.test(address)
    && password.length >= 6 && confirm === password;
  const remember = useAuthStore(state => state.rememberVerification);

  const mutation = useMutation({
    mutationFn: variables => authService.register(variables.email, variables.password, variables.name),
    onSuccess: (data, submitted) => {
      setPassword('');
      setConfirm('');
      const address = data?.email || submitted.email;
      remember(address, data ?? {});
      navigation.replace('OtpVerify', { email: address, alreadySent: data?.codeSent === false });
    },
  });

  function submit() {
    if (canSubmit && !mutation.isPending) {
      Keyboard.dismiss();
      mutation.mutate({ email: address, password, name: name.trim() });
    }
  }

  return (
    <AuthLayout
      navigation={navigation}
      title="Tạo tài khoản"
      detail="Mã xác thực 6 số sẽ được gửi qua email."
      step="Bước 1 / 2"
      error={mutation.error?.message}
    >
      <Field
        label="Tên hiển thị"
        placeholder="Ví dụ: Minh Khang"
        autoComplete="name"
        returnKeyType="next"
        submitBehavior="submit"
        onSubmitEditing={() => emailRef.current?.focus()}
        maxLength={100}
        value={name}
        onChangeText={setName}
      />
      <Field
        label="Email"
        placeholder="ban@email.com"
        ref={emailRef}
        autoComplete="email"
        autoCorrect={false}
        returnKeyType="next"
        submitBehavior="submit"
        onSubmitEditing={() => passwordRef.current?.focus()}
        autoCapitalize="none"
        keyboardType="email-address"
        value={email}
        onChangeText={setEmail}
      />
      <Field
        label="Mật khẩu"
        placeholder="Ít nhất 6 ký tự"
        ref={passwordRef}
        autoCapitalize="none"
        returnKeyType="next"
        submitBehavior="submit"
        onSubmitEditing={() => confirmRef.current?.focus()}
        autoComplete="new-password"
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
      <Field
        label="Xác nhận mật khẩu"
        error={mismatch ? 'Mật khẩu xác nhận chưa khớp.' : undefined}
        ref={confirmRef}
        autoCapitalize="none"
        returnKeyType="go"
        onSubmitEditing={submit}
        placeholder="Nhập lại mật khẩu"
        autoComplete="new-password"
        secureTextEntry={!showPwd}
        value={confirm}
        onChangeText={setConfirm}
      />
      <Button
        title="Nhận mã xác thực"
        loading={mutation.isPending}
        disabled={!canSubmit}
        onPress={submit}
      />
      <Button
        title="Đã có tài khoản? Đăng nhập"
        variant="ghost"
        onPress={() => navigation.navigate('Login')}
      />
    </AuthLayout>
  );
}
