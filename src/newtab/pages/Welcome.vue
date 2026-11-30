<template>
  <div class="mx-auto max-w-xl py-16">
    <h1 class="mb-8 text-3xl font-semibold">{{ t('welcome.title') }}</h1>
    <p>{{ t('welcome.hermesDescription') }}</p>
    <router-link
      to="/workflows"
      class="mt-6 inline-block text-accent underline"
    >
      {{ t('common.workflow', 2) }}
    </router-link>
  </div>
</template>
<script setup>
import { useI18n } from 'vue-i18n';

const { t } = useI18n();
</script>
