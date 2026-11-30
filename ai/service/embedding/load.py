# from langchain_docling.loader import DoclingLoader
from langchain_unstructured import UnstructuredLoader


# 각 로더마다 각각의 매개변수지만, 공통 API-> (BaseLoader)를 공유한다.

FILE_PATH = '/Users/mac/Desktop/python_memory_pipeline.html'

# ======= 1. " 초기화 "========
# 다른 형태 -> DOCUMENT 형태로 변환
loader = UnstructuredLoader(file_path=FILE_PATH)


# =========" 2. 문서 load "===========
# 모든 문서 load
#load = loader.load()
#print(load)

# 큰 데이터셋일땐 lazy_load() 사용 -> 현재 이거 채택
pages = []
for doc in loader.load() :
    pages.append(doc)

print(pages[0])
print("====")
print(pages[0].metadata)

