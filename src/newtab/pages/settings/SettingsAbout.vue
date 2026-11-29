<template>
  <div class="max-w-lg">
    <div class="bg-box-transparent mb-2 inline-block rounded-full p-3">
      <img src="@/assets/svg/hermes-logo.svg" class="w-14" />
    </div>
    <p class="text-2xl font-semibold">{{ brand.name }}</p>
    <p class="mt-1 text-sm font-medium text-gray-600 dark:text-gray-300">
      <a
        href="https://github.com/AutomaApp/automa"
        target="_blank"
        rel="noopener"
        class="text-accent underline"
      >
        {{ brand.attribution }}
      </a>
    </p>
    <p class="mb-2 mt-1">Version: {{ extensionVersion }}</p>
    <p class="text-gray-600 dark:text-gray-200">
      Browser automation extension powered by the Automa visual editor and
      workflow engine. Auto-fill forms, automate repetitive tasks, take
      screenshots, or extract page data using visual workflows.
    </p>
    <p class="mt-4 text-sm text-gray-600 dark:text-gray-300">
      License: {{ brand.license }}
    </p>
    <div class="my-8 border-b dark:border-gray-700"></div>
    <h2 class="text-xl font-semibold">Contributors</h2>
    <p class="mt-1 text-gray-600 dark:text-gray-200">
      Thanks to the Automa maintainers and everyone who has submitted issues,
      made suggestions, and helped make the upstream project better.
    </p>
    <p class="mt-3 mb-12">
      <a
        href="https://github.com/AutomaApp/automa/graphs/contributors"
        target="_blank"
        rel="noopener"
        class="text-accent underline"
      >
        View upstream Automa contributors on GitHub
      </a>
    </p>
  </div>
</template>
<script setup>
import browser from 'webextension-polyfill';
import { brand } from '@hermes/config/brand';

const extensionVersion = browser.runtime.getManifest().version;
</script>
