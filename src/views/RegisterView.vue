<script setup>
/**
 * 注册页（src/views/RegisterView.vue）
 * ------------------------------------------------------------
 * 前端校验只做"提交前友好提示"，真正的规则（用户名格式、密码长度、查重）
 * 以后端为准，前端提示文案与后端保持一致，避免两边说法不同让用户困惑。
 */
import { ref } from 'vue';
import { useRouter } from 'vue-router';
import AuthShell from '@/components/AuthShell.vue';
import { authApi } from '@/api';
import { authStore } from '@/stores/auth';
import { toast } from '@/stores/toast';

const router = useRouter();

const form = ref({ username: '', password: '', confirmPassword: '' });
const loading = ref(false);
const errorMessage = ref('');

function validate() {
  const username = form.value.username.trim();

  if (!/^[a-zA-Z0-9_]{3,20}$/.test(username)) {
    return '用户名需为 3~20 位字母、数字或下划线';
  }
  if (form.value.password.length < 6 || form.value.password.length > 32) {
    return '密码长度需要在 6~32 位之间';
  }
  if (form.value.password !== form.value.confirmPassword) {
    return '两次输入的密码不一致';
  }
  return '';
}

async function handleSubmit() {
  errorMessage.value = '';

  const message = validate();
  if (message) {
    errorMessage.value = message;
    return;
  }

  loading.value = true;
  try {
    // 后端注册成功后直接返回 token，相当于注册即登录，少一次手动登录
    const res = await authApi.register({
      username: form.value.username.trim(),
      password: form.value.password,
    });

    authStore.setAuth(res.data);
    toast.success('注册成功，已自动登录');
    router.replace('/');
  } catch (error) {
    errorMessage.value = error.message;
  } finally {
    loading.value = false;
  }
}
</script>

<template>
  <AuthShell title="创建账号" subtitle="注册后即可发布自己的提示词素材">
    <form class="form" @submit.prevent="handleSubmit">
      <div class="field">
        <label class="label" for="reg-username">
          用户名<span class="req">*</span>
        </label>
        <input
          id="reg-username"
          v-model="form.username"
          class="input"
          type="text"
          autocomplete="username"
          placeholder="3~20 位字母、数字或下划线"
          maxlength="20"
        />
        <span class="hint">登录时使用，注册后不可修改</span>
      </div>

      <div class="field">
        <label class="label" for="reg-password">
          密码<span class="req">*</span>
        </label>
        <input
          id="reg-password"
          v-model="form.password"
          class="input"
          type="password"
          autocomplete="new-password"
          placeholder="6~32 位"
          maxlength="32"
        />
      </div>

      <div class="field">
        <label class="label" for="reg-confirm">
          确认密码<span class="req">*</span>
        </label>
        <input
          id="reg-confirm"
          v-model="form.confirmPassword"
          class="input"
          type="password"
          autocomplete="new-password"
          placeholder="再输入一次密码"
          maxlength="32"
        />
      </div>

      <p v-if="errorMessage" class="form-error">{{ errorMessage }}</p>

      <button class="btn btn-primary btn-block" type="submit" :disabled="loading">
        <span v-if="loading" class="spinner spinner--sm"></span>
        {{ loading ? '注册中…' : '注册并登录' }}
      </button>

      <p class="form-foot">
        已有账号？
        <router-link to="/login">直接登录</router-link>
      </p>
    </form>
  </AuthShell>
</template>

<style scoped>
.form {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.form-error {
  padding: 9px 12px;
  border-radius: var(--radius-sm);
  background: var(--c-danger-soft);
  color: #8c3324;
  font-size: 12.5px;
  border: 1px solid #f0d5d0;
}

.form-foot {
  margin-top: 4px;
  text-align: center;
  font-size: 13px;
  color: var(--c-text-2);
}
</style>
