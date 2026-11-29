<template>
  <ui-modal :title="t('workflowPermissions.title')" persist>
    <p class="font-semibold">
      {{ t('workflowPermissions.description') }}
    </p>
    <ui-list class="mt-2 space-y-1">
      <ui-list-item
        v-for="permission in permissions"
        :key="permission"
        small
        style="align-items: flex-start"
      >
        <v-remixicon :name="icons[permission]" class="mt-1" />
        <div class="ml-4 flex-1 overflow-hidden">
          <p class="leading-tight">
            {{ t(`workflowPermissions.${permission}.title`) }}
          </p>
          <p class="leading-tight text-gray-600 dark:text-gray-200">
            {{ t(`workflowPermissions.${permission}.description`) }}
          </p>
        </div>
      </ui-list-item>
      <ui-list-item
        v-for="origin in origins"
        :key="origin"
        small
        style="align-items: flex-start"
      >
        <v-remixicon name="riGlobalLine" class="mt-1" />
        <div class="ml-4 flex-1 overflow-hidden">
          <p class="leading-tight font-mono text-sm">
            {{ origin }}
          </p>
          <p class="leading-tight text-gray-600 dark:text-gray-200">
            Allow HERMES to access and run workflows on this domain.
          </p>
        </div>
      </ui-list-item>
    </ui-list>
    <div class="mt-8 text-right">
      <ui-button class="mr-2" @click="emit('update:modelValue', false)">
        {{ t('common.cancel') }}
      </ui-button>
      <ui-button variant="accent" @click="requestPermission">
        {{ t('workflow.blocks.clipboard.grantPermission') }}
      </ui-button>
    </div>
  </ui-modal>
</template>
<script setup>
import { toRaw } from 'vue';
import { useI18n } from 'vue-i18n';
import browser from 'webextension-polyfill';
import { syncAuthorizedContentScripts } from '@hermes/permissions/domains';

const props = defineProps({
  permissions: {
    type: Array,
    default: () => [],
  },
  origins: {
    type: Array,
    default: () => [],
  },
});
const emit = defineEmits(['update:modelValue', 'granted']);

const { t } = useI18n();

const icons = {
  cookies: 'mdiCookieOutline',
  downloads: 'riDownloadLine',
  clipboardRead: 'riClipboardLine',
  contextMenus: 'riFileListLine',
  notifications: 'riNotification3Line',
};

function requestPermission() {
  const payload = {};
  const rawPermissions = toRaw(props.permissions);
  const rawOrigins = toRaw(props.origins);
  if (rawPermissions.length > 0) payload.permissions = rawPermissions;
  if (rawOrigins.length > 0) payload.origins = rawOrigins;

  browser.permissions.request(payload).then((granted) => {
    if (granted && rawOrigins.length > 0) {
      syncAuthorizedContentScripts().catch((error) => {
        console.error(error);
      });
    }
    emit('update:modelValue', false);
    emit('granted', Boolean(granted));
  });
}
</script>
