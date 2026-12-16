<script setup>
/**
 * 登录/注册页共用的外壳（src/components/AuthShell.vue）
 * ------------------------------------------------------------
 * 左侧品牌介绍（大屏展示用），右侧放表单。
 * 小屏（<860px）自动隐藏左侧，只保留表单，保证手机上可用。
 */
defineProps({
  title: { type: String, required: true },
  subtitle: { type: String, default: '' },
});

// 字面量双大括号必须通过变量输出，直接写在模板里会被 Vue 当作插值解析
const varToken = '{{变量}}';
</script>

<template>
  <div class="auth-page">
    <div class="auth-card">
      <!-- 左：品牌介绍 -->
      <aside class="auth-side">
        <div class="side-badge">AI 应用专业 · 课程实践</div>
        <h1 class="side-title">把调试好的<br />提示词沉淀下来</h1>
        <p class="side-desc">
          Prompt工坊用于存放 RAG、智能体、代码类提示词，
          支持变量实时填充、平台标签筛选与私有权限控制。
        </p>

        <ul class="side-list">
          <li><span class="dot"></span>变量占位 {{ varToken }} 一键填充预览</li>
          <li><span class="dot"></span>按扣子 / 腾讯元器 / 通用大模型筛选</li>
          <li><span class="dot"></span>私有提示词仅自己可见</li>
        </ul>

        <!-- 纯装饰光斑，营造层次 -->
        <div class="side-glow glow-1"></div>
        <div class="side-glow glow-2"></div>
      </aside>

      <!-- 右：表单 -->
      <section class="auth-form">
        <header class="form-head">
          <h2>{{ title }}</h2>
          <p v-if="subtitle">{{ subtitle }}</p>
        </header>
        <slot />
      </section>
    </div>
  </div>
</template>

<style scoped>
.auth-page {
  min-height: calc(100vh - var(--header-height) - 60px);
  display: grid;
  place-items: center;
  padding: 40px 20px 60px;
}

.auth-card {
  width: min(920px, 100%);
  display: grid;
  grid-template-columns: 1fr 1fr;
  background: var(--c-surface);
  border: 1px solid var(--c-border);
  border-radius: 22px;
  box-shadow: 0 24px 60px rgba(24, 30, 55, 0.1);
  overflow: hidden;
}

/* ---------------- 左侧 ---------------- */
.auth-side {
  position: relative;
  padding: 44px 40px;
  color: #eef2ff;
  background: linear-gradient(150deg, #312e81 0%, #4f46e5 55%, #4f46e5 100%);
  overflow: hidden;
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 16px;
}

.side-badge {
  align-self: flex-start;
  padding: 4px 10px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.16);
  font-size: 11.5px;
  letter-spacing: 0.4px;
}

.side-title {
  font-size: 27px;
  line-height: 1.35;
  font-weight: 750;
  letter-spacing: -0.4px;
}

.side-desc {
  font-size: 13.5px;
  line-height: 1.75;
  color: rgba(238, 242, 255, 0.8);
}

.side-list {
  list-style: none;
  margin: 6px 0 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 10px;
  font-size: 13px;
  color: rgba(238, 242, 255, 0.92);
}

.side-list li {
  display: flex;
  align-items: center;
  gap: 9px;
}

.dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: #67e8f9;
  box-shadow: 0 0 0 4px rgba(103, 232, 249, 0.18);
  flex: none;
}

/* 背景光斑 */
.side-glow {
  position: absolute;
  border-radius: 50%;
  filter: blur(36px);
  pointer-events: none;
}

.glow-1 {
  width: 200px;
  height: 200px;
  right: -70px;
  top: -60px;
  background: rgba(34, 211, 238, 0.35);
}

.glow-2 {
  width: 240px;
  height: 240px;
  left: -90px;
  bottom: -110px;
  background: rgba(168, 85, 247, 0.32);
}

/* ---------------- 右侧表单 ---------------- */
.auth-form {
  padding: 40px 38px;
  display: flex;
  flex-direction: column;
  justify-content: center;
}

.form-head {
  margin-bottom: 22px;
}

.form-head h2 {
  font-size: 22px;
  font-weight: 700;
  letter-spacing: -0.2px;
}

.form-head p {
  margin-top: 6px;
  font-size: 13px;
  color: var(--c-text-2);
}

/* ---------------- 小屏 ---------------- */
@media (max-width: 860px) {
  .auth-card {
    grid-template-columns: 1fr;
  }

  .auth-side {
    display: none;
  }

  .auth-form {
    padding: 30px 22px;
  }

  .auth-page {
    padding-top: 24px;
  }
}
</style>
