<script setup>
/**
 * 配图上传组件（src/components/ImageUploader.vue）
 * ------------------------------------------------------------
 * 社区发帖 / 回复共用：一次可选多张 → 逐张上传 → 网格预览 → 随表单提交。
 * 仅接受 JPG / PNG（按钮旁明确标注），最多 9 张，单张上限 5MB。
 * 用法：<ImageUploader v-model="form.imageUrls" />
 */
import { ref, computed } from 'vue';
import { uploadApi } from '@/api';
import { toast } from '@/stores/toast';

const props = defineProps({
  modelValue: { type: Array, default: () => [] },
  max: { type: Number, default: 9 },
});
const emit = defineEmits(['update:modelValue']);

const uploading = ref(false);
const fileInput = ref(null);

const urls = computed(() => props.modelValue || []);
const isFull = computed(() => urls.value.length >= props.max);

function triggerPicker() {
  if (uploading.value || isFull.value) return;
  fileInput.value?.click();
}

async function handleFiles(event) {
  const files = Array.from(event.target.files || []);
  // 允许重新选择同一张图
  event.target.value = '';
  if (!files.length) return;

  const remaining = props.max - urls.value.length;
  if (remaining <= 0) {
    toast.error(`最多只能上传 ${props.max} 张图片`);
    return;
  }

  const picked = [];
  for (const file of files) {
    if (picked.length >= remaining) break;
    const isJpgPng = /^image\/(jpeg|png)$/i.test(file.type) || /\.(jpe?g|png)$/i.test(file.name);
    if (!isJpgPng) {
      toast.error('仅支持 JPG / PNG 格式的图片');
      continue;
    }
    if (file.size > 5 * 1024 * 1024) {
      toast.error('单张图片不能超过 5MB');
      continue;
    }
    picked.push(file);
  }
  if (!picked.length) return;

  uploading.value = true;
  const uploaded = [];
  try {
    for (const file of picked) {
      const res = await uploadApi.uploadImage(file);
      uploaded.push(res.data.url);
    }
    if (uploaded.length) {
      emit('update:modelValue', [...urls.value, ...uploaded]);
      toast.success(`已上传 ${uploaded.length} 张图片`);
    }
  } catch (error) {
    toast.error(error.message || '图片上传失败');
  } finally {
    uploading.value = false;
  }
}

function removeAt(index) {
  const next = urls.value.filter((_, i) => i !== index);
  emit('update:modelValue', next);
}
</script>

<template>
  <div class="uploader">
    <input
      ref="fileInput"
      class="file-input"
      type="file"
      accept=".jpg,.jpeg,.png,image/jpeg,image/png"
      multiple
      @change="handleFiles"
    />

    <div v-if="urls.length" class="preview-grid">
      <div v-for="(url, index) in urls" :key="url + '-' + index" class="preview-item">
        <img :src="url" :alt="`配图 ${index + 1}`" />
        <button class="remove-btn" type="button" title="移除" @click="removeAt(index)">×</button>
      </div>
    </div>

    <button
      v-if="!isFull"
      class="upload-btn"
      type="button"
      :disabled="uploading"
      @click="triggerPicker"
    >
      {{ uploading ? '上传中…' : (urls.length ? '继续添加' : '上传图片') }}
    </button>

    <span class="format-hint">仅支持 .jpg / .png · 最多 {{ max }} 张</span>
  </div>
</template>

<style scoped>
.uploader {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}

.file-input {
  display: none;
}

.preview-grid {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.preview-item {
  position: relative;
  display: inline-block;
}

.preview-item img {
  display: block;
  width: 72px;
  height: 72px;
  border-radius: 10px;
  border: 1px solid #e4e8ea;
  object-fit: cover;
}

.remove-btn {
  position: absolute;
  top: -7px;
  right: -7px;
  width: 20px;
  height: 20px;
  padding: 0;
  border: none;
  border-radius: 999px;
  background: #a83c2c;
  color: #fff;
  font-size: 14px;
  line-height: 1;
  cursor: pointer;
  display: grid;
  place-items: center;
}

.upload-btn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 6px 11px;
  border: 1px dashed #cdd4d8;
  border-radius: 10px;
  background: #fafbfc;
  color: #242830;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
  transition: background 0.2s ease, border-color 0.2s ease;
}

.upload-btn:hover:not(:disabled) {
  background: #eef1f3;
  border-color: #cdd4d8;
}

.upload-btn:disabled {
  opacity: 0.6;
  cursor: default;
}

.format-hint {
  font-size: 12px;
  color: var(--c-text-3);
  white-space: nowrap;
  line-height: 1.4;
}
</style>
