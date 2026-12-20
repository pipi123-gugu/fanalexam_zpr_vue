<script setup>
/**
 * 全站页脚（src/components/SiteFooter.vue）
 * ------------------------------------------------------------
 * 参考主流官网的页脚结构，从上到下分两层：
 *   1. 四列信息区：品牌简介 / 平台导航 / 快捷入口 / 联系我们
 *   2. 分隔线 + 版权行（右侧带「回到顶部」）
 * 联系信息集中定义在下方 contact 常量里，填写真实信息只需改这一处。
 */
// ★★★ 联系信息占位符 —— 在这里填写真实信息 ★★★
const contact = {
  email: '2499406867@qq.com', // 邮箱：改成真实邮箱
  phone: '+86-13828078712', // 电话：改成真实电话
  address: '广东科学技术职业学院', // 地址：改成真实地址
};

// 平台主导航：与顶栏保持同一套入口
const NAV_LINKS = [
  { label: '提示词广场', to: '/' },
  { label: '提示词交流', to: '/community' },
  { label: '交流分区', to: '/community/sections' },
  { label: '教学资源', to: '/resources' },
];

// 个人快捷入口（需登录的页面由路由守卫统一拦截并引导登录）
const QUICK_LINKS = [
  { label: '发布提示词', to: '/create' },
  { label: '我的收藏', to: '/me/collections' },
  { label: '消息提醒', to: '/notifications' },
  { label: '私信', to: '/messages' },
  { label: '我的关注', to: '/me/following' },
];

function scrollToTop() {
  window.scrollTo({ top: 0, behavior: 'smooth' });
}
</script>

<template>
  <footer class="site-footer">
    <div class="footer-inner">
      <!-- 四列信息区 -->
      <div class="footer-grid">
        <!-- 品牌 -->
        <div class="footer-brand">
          <router-link to="/" class="brand">
            <span class="brand-mark" aria-hidden="true">P</span>
            <span class="brand-text">
              <strong>Prompt工坊</strong>
              <small>提示词素材库</small>
            </span>
          </router-link>
          <p class="brand-desc">
            收录 RAG 知识库、智能体、代码、课程学习等场景的提示词素材，支持在线检索、变量预览与社区交流。
          </p>
        </div>

        <!-- 平台导航 -->
        <nav class="footer-col" aria-label="平台导航">
          <h3 class="footer-title">平台导航</h3>
          <ul class="footer-links">
            <li v-for="link in NAV_LINKS" :key="link.to">
              <router-link :to="link.to" class="footer-link">{{ link.label }}</router-link>
            </li>
          </ul>
        </nav>

        <!-- 快捷入口 -->
        <nav class="footer-col" aria-label="快捷入口">
          <h3 class="footer-title">快捷入口</h3>
          <ul class="footer-links">
            <li v-for="link in QUICK_LINKS" :key="link.to">
              <router-link :to="link.to" class="footer-link">{{ link.label }}</router-link>
            </li>
          </ul>
        </nav>

        <!-- 联系我们 -->
        <section class="footer-col footer-contact" aria-label="联系我们">
          <h3 class="footer-title">联系我们</h3>
          <ul class="contact-list">
            <li class="contact-item">
              <span class="contact-icon" aria-hidden="true">
                <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                  <rect x="3" y="5" width="18" height="14" rx="2" />
                  <path d="m3 7 9 6 9-6" />
                </svg>
              </span>
              <a :href="`mailto:${contact.email}`" class="contact-value">{{ contact.email }}</a>
            </li>
            <li class="contact-item">
              <span class="contact-icon" aria-hidden="true">
                <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                  <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.91.34 1.85.57 2.81.7A2 2 0 0 1 22 16.92z" />
                </svg>
              </span>
              <a :href="`tel:${contact.phone.replace(/[^0-9+-]/g, '')}`" class="contact-value">{{ contact.phone }}</a>
            </li>
            <li class="contact-item">
              <span class="contact-icon" aria-hidden="true">
                <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                  <path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0z" />
                  <circle cx="12" cy="10" r="3" />
                </svg>
              </span>
              <span class="contact-value">{{ contact.address }}</span>
            </li>
          </ul>
        </section>
      </div>

      <!-- 版权行 -->
      <div class="footer-divider"></div>
      <div class="footer-bottom">
        <p class="footer-copy">© {{ new Date().getFullYear() }} Prompt工坊 · 提示词素材库</p>
        <button type="button" class="to-top" @click="scrollToTop">
          回到顶部
          <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M12 19V5" />
            <path d="m5 12 7-7 7 7" />
          </svg>
        </button>
      </div>
    </div>
  </footer>
</template>

<style scoped>
.site-footer {
  margin-top: 0;
  background: var(--c-surface);
  border-top: 1px solid var(--c-border);
}

.footer-inner {
  max-width: 1200px;
  margin: 0 auto;
  padding: 52px 24px 24px;
}

/* ---------- 四列信息区 ---------- */
.footer-grid {
  display: grid;
  grid-template-columns: 1.5fr 0.85fr 0.9fr 1.35fr;
  gap: 36px 40px;
}

.brand {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  color: var(--c-text);
}

.brand-mark {
  width: 34px;
  height: 34px;
  border-radius: 10px;
  display: grid;
  place-items: center;
  color: #fff;
  font-weight: 800;
  font-size: 17px;
  background: linear-gradient(135deg, #3a3e45, #242830 55%, #4a4f57);
  box-shadow: 0 4px 12px rgba(36, 40, 48, 0.28);
}

.brand-text {
  display: flex;
  flex-direction: column;
  line-height: 1.15;
}

.brand-text strong {
  font-size: 16px;
  letter-spacing: -0.2px;
  color: var(--c-text);
}

.brand-text small {
  font-size: 11px;
  letter-spacing: 0.4px;
  color: var(--c-text-3);
  margin-top: 2px;
}

.brand-desc {
  margin: 16px 0 0;
  max-width: 300px;
  font-size: 13.5px;
  line-height: 1.8;
  color: var(--c-text-2);
}

.footer-title {
  margin: 0 0 14px;
  font-size: 13.5px;
  font-weight: 700;
  letter-spacing: 0.3px;
  color: var(--c-text);
}

.footer-links {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.footer-link {
  display: inline-flex;
  align-items: center;
  font-size: 13.5px;
  color: var(--c-text-2);
  transition: color var(--transition), transform var(--transition);
}

.footer-link:hover {
  color: var(--c-accent);
  transform: translateX(2px);
}

/* ---------- 联系我们 ---------- */
.contact-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.contact-item {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}

.contact-icon {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  border-radius: var(--radius-sm);
  background: var(--c-accent-soft);
  color: var(--c-accent);
}

.contact-value {
  font-size: 13.5px;
  color: var(--c-text-2);
  word-break: break-all;
}

a.contact-value {
  transition: color var(--transition);
}

a.contact-value:hover {
  color: var(--c-accent);
}

/* ---------- 底栏 ---------- */
.footer-divider {
  height: 1px;
  background: var(--c-border);
  margin: 34px 0 18px;
}

.footer-bottom {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  flex-wrap: wrap;
}

.footer-copy {
  margin: 0;
  font-size: 12.5px;
  color: var(--c-text-3);
}

.to-top {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 6px 12px;
  font: inherit;
  font-size: 12.5px;
  color: var(--c-text-2);
  background: transparent;
  border: 1px solid var(--c-border);
  border-radius: 999px;
  cursor: pointer;
  transition: color var(--transition), border-color var(--transition), background var(--transition);
}

.to-top:hover {
  color: var(--c-accent);
  border-color: var(--c-accent);
  background: var(--c-accent-soft);
}

/* ---------- 响应式 ---------- */
@media (max-width: 960px) {
  .footer-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 30px 32px;
  }

  .footer-brand {
    grid-column: 1 / -1;
  }

  .brand-desc {
    max-width: 520px;
  }

  .footer-contact {
    grid-column: 1 / -1;
  }

  .contact-list {
    flex-direction: row;
    flex-wrap: wrap;
    gap: 12px 32px;
  }
}

@media (max-width: 640px) {
  .footer-inner {
    padding: 36px 20px 20px;
  }

  /* 手机端保持两列：平台导航 / 快捷入口并排，品牌与联系各占整行 */
  .footer-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 26px 20px;
  }

  .footer-brand,
  .footer-contact {
    grid-column: 1 / -1;
  }

  .contact-list {
    flex-direction: column;
    gap: 12px;
  }

  .footer-bottom {
    justify-content: center;
  }
}
</style>
