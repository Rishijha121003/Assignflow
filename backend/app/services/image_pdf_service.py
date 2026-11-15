import hashlib
import io
import logging
from typing import List, Tuple
from PIL import Image, ImageOps

logger = logging.getLogger("assignflow.image_pdf")

MAX_INPUT_BYTES = 35 * 1024 * 1024      # 35MB total upload ceiling
MAX_OUTPUT_BYTES = 10 * 1024 * 1024     # 10MB PDF output ceiling
MAX_IMAGE_DIMENSION = 2048              # Max width or height for page clarity and size

# Reject decompression bombs before decode (~40 megapixels, ≈120MP RGB uncompressed)
Image.MAX_IMAGE_PIXELS = 40_000_000


def compile_photos_to_pdf(photos: List[Tuple[str, bytes]]) -> Tuple[bytes, str]:
    """
    Assembles multiple smartphone photos into a single standardized PDF document.
    - Auto-corrects EXIF orientation.
    - Converts all color profiles/modes to standard RGB.
    - Resizes high-resolution photos while preserving sharpness.
    - Enforces strict 35MB request ceiling, 10MB PDF output limit, and a 40 megapixel per-image decode cap (decompression bomb protection).

    Args:
        photos: List of (filename, file_bytes)

    Returns:
        Tuple of (pdf_bytes, sha256_checksum)
    """
    if not photos:
        raise ValueError("At least one photo is required to compile a PDF submission.")

    if len(photos) > 30:
        raise ValueError("Cannot submit more than 30 photos in a single submission.")

    total_input_size = sum(len(b) for _, b in photos)
    if total_input_size > MAX_INPUT_BYTES:
        raise ValueError(
            f"Total upload size of {total_input_size / (1024 * 1024):.1f}MB exceeds the maximum allowed 35MB ceiling."
        )

    processed_images: List[Image.Image] = []

    try:
        for idx, (filename, raw_bytes) in enumerate(photos):
            try:
                img = Image.open(io.BytesIO(raw_bytes))

                # EXIF orientation auto-rotation
                try:
                    img = ImageOps.exif_transpose(img)
                except Exception:
                    pass  # Fall back to un-transposed if EXIF is corrupt

                # Normalize mode to RGB
                if img.mode != "RGB":
                    img = img.convert("RGB")

                # Scale down if beyond maximum resolution
                width, height = img.size
                if max(width, height) > MAX_IMAGE_DIMENSION:
                    scale = MAX_IMAGE_DIMENSION / float(max(width, height))
                    new_width = int(width * scale)
                    new_height = int(height * scale)
                    img = img.resize((new_width, new_height), Image.Resampling.LANCZOS)
            except Exception as e:
                raise ValueError(f"Failed to process photo #{idx + 1} ('{filename}'): {str(e)}")

            processed_images.append(img)

        # Assemble images into PDF
        first_page = processed_images[0]
        remaining_pages = processed_images[1:] if len(processed_images) > 1 else []

        pdf_io = io.BytesIO()
        first_page.save(
            pdf_io,
            format="PDF",
            save_all=True,
            append_images=remaining_pages,
            resolution=150.0,
        )

        pdf_bytes = pdf_io.getvalue()

        # Enforce 10MB limit
        if len(pdf_bytes) > MAX_OUTPUT_BYTES:
            # Recompress with smaller dimensions if initial PDF is too large
            logger.info("PDF size %d exceeded 10MB, attempting aggressive compression", len(pdf_bytes))
            compressed_images: List[Image.Image] = []
            for img in processed_images:
                w, h = img.size
                scale = 1400 / float(max(w, h))
                c_img = img.resize((int(w * scale), int(h * scale)), Image.Resampling.LANCZOS)
                compressed_images.append(c_img)

            pdf_io = io.BytesIO()
            compressed_images[0].save(
                pdf_io,
                format="PDF",
                save_all=True,
                append_images=compressed_images[1:],
                resolution=100.0,
            )
            pdf_bytes = pdf_io.getvalue()

            if len(pdf_bytes) > MAX_OUTPUT_BYTES:
                raise ValueError(
                    f"Generated PDF of {len(pdf_bytes) / (1024 * 1024):.1f}MB exceeds the maximum allowed 10MB limit."
                )

        if not pdf_bytes.startswith(b"%PDF-"):
            raise ValueError("Compiled output does not conform to valid PDF structure.")

        sha256_hash = hashlib.sha256(pdf_bytes).hexdigest()
        return pdf_bytes, sha256_hash

    finally:
        for img in processed_images:
            try:
                img.close()
            except Exception:
                pass

