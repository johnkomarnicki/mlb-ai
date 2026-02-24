<script setup lang="ts">
// Admin guard
const user = useSupabaseUser();

if (!user.value || user.value.email !== "johnkomarnickicontact@gmail.com") {
  throw createError({
    statusCode: 403,
    statusMessage: "Access Denied",
  });
}

useSeoMeta({
  title: "Admin - CBB Predictions Upload",
  robots: "noindex, nofollow",
});

const toast = useToast();
const isLoading = ref(false);
const selectedFiles = ref<File[]>([]);
const previewUrls = ref<string[]>([]);

function onFileChange(event: Event) {
  const input = event.target as HTMLInputElement;
  if (!input.files) return;

  const files = Array.from(input.files);
  selectedFiles.value = files;

  // Generate preview URLs
  previewUrls.value.forEach((url) => URL.revokeObjectURL(url));
  previewUrls.value = files.map((file) => URL.createObjectURL(file));
}

function removeFile(index: number) {
  URL.revokeObjectURL(previewUrls.value[index]);
  selectedFiles.value.splice(index, 1);
  previewUrls.value.splice(index, 1);
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result as string;
      const base64 = result.split(",")[1];
      resolve(base64);
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

async function uploadPredictions() {
  if (selectedFiles.value.length === 0) {
    toast.add({ title: "No files selected", color: "warning" });
    return;
  }

  isLoading.value = true;

  try {
    const base64Images = await Promise.all(
      selectedFiles.value.map((file) => fileToBase64(file))
    );

    const result = await $fetch("/api/processCbbPredictions", {
      method: "POST",
      body: { images: base64Images },
    });

    toast.add({
      title: "Success!",
      description: result.message,
      color: "success",
    });

    if (result.errors && result.errors.length > 0) {
      toast.add({
        title: `${result.errors.length} image(s) had errors`,
        description: result.errors
          .map((e: any) => `Image ${e.imageIndex + 1}: ${e.error}`)
          .join("; "),
        color: "warning",
      });
    }

    // Clear selection after success
    selectedFiles.value = [];
    previewUrls.value = [];
  } catch (err: any) {
    toast.add({
      title: "Upload failed",
      description: err?.data?.message || err?.message || "Unknown error",
      color: "error",
    });
  } finally {
    isLoading.value = false;
  }
}
</script>

<template>
  <div class="py-12 md:py-24">
    <div class="flex flex-col gap-10 container mx-auto max-w-2xl">
      <div>
        <h1 class="text-3xl font-bold mb-2">CBB Predictions Upload</h1>
        <p class="text-gray-500">
          Upload screenshot images of CBB prediction sheets. Each image will be
          processed with AI to extract game predictions.
        </p>
      </div>

      <div class="flex flex-col gap-4">
        <label class="block text-sm font-medium">
          Select Prediction Screenshots
        </label>
        <input
          type="file"
          accept="image/*"
          multiple
          @change="onFileChange"
          class="block w-full text-sm text-gray-500 file:mr-4 file:py-2 file:px-4 file:rounded-lg file:border-0 file:text-sm file:font-semibold file:bg-primary/10 file:text-primary hover:file:bg-primary/20 cursor-pointer"
        />

        <!-- Image Previews -->
        <div
          v-if="previewUrls.length > 0"
          class="grid grid-cols-2 gap-4"
        >
          <div
            v-for="(url, index) in previewUrls"
            :key="index"
            class="relative border border-gray-200 rounded-lg overflow-hidden"
          >
            <img
              :src="url"
              :alt="`Preview ${index + 1}`"
              class="w-full h-auto"
            />
            <UButton
              @click="removeFile(index)"
              color="error"
              variant="solid"
              size="xs"
              icon="i-lucide-x"
              class="absolute top-2 right-2"
            />
          </div>
        </div>

        <UButton
          @click="uploadPredictions"
          :loading="isLoading"
          :disabled="selectedFiles.length === 0"
          size="xl"
          class="w-full"
        >
          {{
            isLoading
              ? "Processing with AI..."
              : `Upload ${selectedFiles.length || ""} Image${selectedFiles.length !== 1 ? "s" : ""}`
          }}
        </UButton>
      </div>
    </div>
  </div>
</template>
