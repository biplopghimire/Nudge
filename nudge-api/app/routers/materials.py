"""Course files by signed link: a picture of the first page, and the whole file.

The links come from the course page (MaterialOut.thumbnailPath / filePath) and expire
after a few hours, so images and the system file viewer can open them without a login.
"""

from fastapi import APIRouter, Depends, Response

from app.deps import get_material_files
from app.services.material_files import MaterialFiles

router = APIRouter(tags=["materials"])
Files = Depends(get_material_files)


@router.get("/materials/thumbnails/{token}", include_in_schema=False)
def thumbnail(token: str, files: MaterialFiles = Files):
    headers = {"Cache-Control": "private, max-age=86400"}
    return Response(files.thumbnail(token), media_type="image/jpeg", headers=headers)


@router.get("/materials/files/{token}", include_in_schema=False)
def file(token: str, files: MaterialFiles = Files):
    data, content_type, name = files.content(token)
    name = name.replace('"', "")
    return Response(
        data,
        media_type=content_type,
        headers={"Content-Disposition": f'inline; filename="{name}"', "Cache-Control": "private, max-age=600"},
    )
