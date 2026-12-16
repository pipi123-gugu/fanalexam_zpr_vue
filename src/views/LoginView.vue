<script setup>
/**
 * 登录页（src/views/LoginView.vue）
 * ------------------------------------------------------------
 * 登录成功后：
 *   - 若地址栏带 redirect（从"发布"页被拦下来的），回到原页面；
 *   - 否则回首页。
 */
import { ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import AuthShell from '@/components/AuthShell.vue';
import { authApi } from '@/api';
import { authStore } from '@/stores/auth';
import { toast } from '@/stores/toast';

const route = useRoute();
const router = useRouter();

const form = ref({ username: '', password: '' });
const loading = ref(false);
const errorMessage = ref('');

async function handleSubmit() {
  errorMessage.value = '';

  // 前端先做一次空值提示，减少无意义的请求
  if (!form.value.username.trim() || !form.value.password) {
    errorMessage.value = '请输入用户名和密码';
    return;
  }

  loading.value = true;
  try {
    const res = await authApi.login({
      username: form.value.username.trim(),
      password: form.value.password,
    });

    // res 结构：{ success, message, data: { token, user } }
    authStore.setAuth(res.data);
    toast.success(`欢迎回来，${res.data.user.nickname || res.data.user.username}`);

    const redirect = route.query.redirect;
    router.replace(typeof redirect === 'string' && redirect.startsWith('/') ? redirect : '/');
  } catch (error) {
    errorMessage.value = error.message;
  } finally {
    loading.value = false;
  }
}
</script>

<template>
  <AuthShell title="登录账号" subtitle="登录后可以发布提示词、收藏与评论">
    <form class="form" @submit.prevent="handleSubmit">
      <div class="field">
        <label class="label" for="login-username">用户名</label>
        <input
          id="login-username"
          v-model="form.username"
          class="input"
          type="text"
          autocomplete="username"
          placeholder="请输入用户名"
          maxlength="20"
        />
      </div>

      <div class="field">
        <label class="label" for="login-password">密码</label>
        <input
          id="login-password"
          v-model="form.password"
          class="input"
          type="password"
          autocomplete="current-password"
          placeholder="请输入密码"
          maxlength="32"
        />
      </div>

      <!-- 错误提示：红色条，不弹 alert -->
      <p v-if="errorMessage" class="form-error">{{ errorMessage }}</p>

      <button class="btn btn-primary btn-block" type="submit" :disabled="loading">
        <span v-if="loading" class="spinner spinner--sm"></span>
        {{ loading ? '登录中…' : '登录' }}
      </button>

      <p class="form-foot">
        还没有账号？
        <router-link to="/register">立即注册</router-link>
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
  color: #9f1239;
  font-size: 12.5px;
  border: 1px solid #fecdd3;
}

.form-foot {
  margin-top: 4px;
  text-align: center;
  font-size: 13px;
  color: var(--c-text-2);
}
</style>
