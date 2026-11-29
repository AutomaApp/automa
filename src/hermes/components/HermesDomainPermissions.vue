<template>
  <div id="authorized-domains" class="mt-12 max-w-xl">
    <p class="mb-1 font-semibold">Authorized Domains</p>
    <p class="mb-3 text-sm text-gray-600 dark:text-gray-300">
      HERMES only injects scripts and accesses websites explicitly authorized by
      you. Scheduled workflows and keyboard shortcuts require the target domains
      to be authorized in advance.
    </p>
    <div class="flex items-center space-x-2">
      <ui-input
        v-model="domainInput"
        placeholder="https://example.com"
        class="flex-1"
        @keyup.enter="authorizeDomain"
      />
      <ui-button variant="accent" @click="authorizeDomain">
        Authorize domain
      </ui-button>
    </div>
    <p v-if="errorMessage" class="mt-2 text-sm text-red-500">
      {{ errorMessage }}
    </p>
    <div v-if="origins.length > 0" class="mt-4 space-y-2">
      <div
        v-for="origin in origins"
        :key="origin"
        class="bg-box-transparent flex items-center justify-between rounded-lg px-3 py-2"
      >
        <span class="truncate font-mono text-sm">{{ origin }}</span>
        <ui-button
          variant="danger"
          class="ml-3 shrink-0 text-xs"
          @click="revokeDomain(origin)"
        >
          Revoke
        </ui-button>
      </div>
    </div>
    <p v-else class="mt-3 text-sm text-gray-500 dark:text-gray-400">
      No persistent domains authorized yet.
    </p>
  </div>
</template>
<script setup>
import { onMounted, ref } from 'vue';
import {
  getAuthorizedOrigins,
  removeOrigins,
  requestOrigins,
  toOriginPattern,
} from '@hermes/permissions/domains';

const domainInput = ref('');
const errorMessage = ref('');
const origins = ref([]);

async function loadOrigins() {
  origins.value = await getAuthorizedOrigins();
}

async function authorizeDomain() {
  errorMessage.value = '';

  const pattern = toOriginPattern(domainInput.value);
  if (!pattern) {
    errorMessage.value =
      'Enter a valid HTTP or HTTPS domain (wildcards are not allowed).';
    return;
  }

  try {
    const granted = await requestOrigins([pattern]);
    if (granted) {
      domainInput.value = '';
      await loadOrigins();
    } else {
      errorMessage.value = `Permission was not granted for ${pattern}.`;
    }
  } catch (error) {
    errorMessage.value =
      error.message || 'Failed to request domain permission.';
  }
}

async function revokeDomain(origin) {
  errorMessage.value = '';
  try {
    await removeOrigins([origin]);
    await loadOrigins();
  } catch (error) {
    errorMessage.value = error.message || 'Failed to revoke domain permission.';
  }
}

onMounted(() => {
  loadOrigins();
});
</script>
