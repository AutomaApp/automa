<template>
  <div class="space-y-3">
    <ui-select
      :model-value="data.action"
      label="Ação"
      @change="update('action', $event)"
    >
      <option value="set">Definir pasta de download</option>
      <option value="clear">Limpar pasta de download</option>
    </ui-select>
    <template v-if="data.action !== 'clear'">
      <edit-autocomplete
        ><ui-input
          :model-value="data.baseFolder"
          label="Sistema"
          @change="update('baseFolder', $event)"
      /></edit-autocomplete>
      <edit-autocomplete
        ><ui-input
          :model-value="data.groupFolder"
          label="Embarcação ou grupo"
          @change="update('groupFolder', $event)"
      /></edit-autocomplete>
      <edit-autocomplete
        ><ui-input
          :model-value="data.filenamePrefix"
          label="Prefixo do arquivo"
          @change="update('filenamePrefix', $event)"
      /></edit-autocomplete>
      <ui-select
        :model-value="data.conflictAction"
        label="Se o arquivo já existir"
        @change="update('conflictAction', $event)"
      >
        <option value="uniquify">Criar nome único</option>
        <option value="overwrite">Substituir</option>
      </ui-select>
      <p class="text-xs text-gray-500 dark:text-gray-400">
        Para pastas dinâmicas com variáveis de loop, posicione este bloco dentro
        do loop antes do download.
      </p>
    </template>
  </div>
</template>
<script setup>
import EditAutocomplete from '@/components/newtab/workflow/edit/EditAutocomplete.vue';

const props = defineProps({ data: { type: Object, required: true } });
const emit = defineEmits(['update:data']);
function update(key, value) {
  emit('update:data', { ...props.data, [key]: value });
}
</script>
