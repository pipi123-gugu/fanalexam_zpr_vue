<script setup>
/**
 * 404 页面（src/views/NotFoundView.vue）
 * 路由兜底：用户输错地址时给出明确引导，而不是白屏。
 */
import { useRouter } from 'vue-router';

const router = useRouter();
</script>

<template>
  <div class="page">
    <div class="container notfound">
      <div class="code">404</div>
      <h1 class="title">页面走丢了</h1>
      <p class="desc">你访问的地址不存在，或者这条提示词已经被删除。</p>
      <div class="actions">
        <button class="btn btn-ghost" type="button" @click="router.back()">返回上一页</button>
        <router-link to="/" class="btn btn-primary">回到提示词广场</router-link>
      </div>
    </div>
  </div>
</template>

<style scoped>
.notfound {
  max-width: 520px;
  padding: 80px 24px;
  text-align: center;
}

.code {
  font-size: 76px;
  font-weight: 800;
  line-height: 1;
  letter-spacing: -4px;
  background: linear-gradient(135deg, #6366f1, #22d3ee);
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
}

.title {
  margin-top: 12px;
  font-size: 22px;
  font-weight: 700;
}

.desc {
  margin: 8px 0 24px;
  font-size: 14px;
  color: var(--c-text-2);
}

.actions {
  display: flex;
  justify-content: center;
  gap: 10px;
  flex-wrap: wrap;
}
</style>
