# from langchain_docling.loader import DoclingLoader
from langchain_unstructured import UnstructuredLoader


# 각 로더마다 각각의 매개변수지만, 공통 API-> (BaseLoader)를 공유한다.

FILE_PATH = '/Users/mac/Desktop/python_memory_pipeline.html'

# 로컬에서 요소를 추출하고, basic 전략으로 최대 500자씩 묶도록 설정한다.
loader = UnstructuredLoader(file_path=FILE_PATH,
                            partition_via_api=False,
                            chunking_strategy='basic',
                            max_characters=500,)

# 파티셔닝과 청킹을 실행하고 LangChain Document 목록을 받는다.
chunks = loader.load()

# DOCUMENT는 page_content와 metadata로 구분된다.
print(chunks[1])


#print("====== CONTENT =======")
#print(chunks[0].page_content)

#print("====== CHUNKING_LENGTH =======")
#print(len(chunks))


#print("====== METADATA =======")
#print(chunks[0].metadata)


#print("====== METADATA.KEYS =======")
#print(chunks[0].metadata.keys())
"""
dict_keys(['source', 'last_modified', 'orig_elements', 'languages', 'file_directory', 'filename', 'filetype', 'category', 'element_id'])
경로,최근 수정된 날짜(시간[분]까지포함),언어, category : 제목,표 같은 종류, element_id : 요소[종류와 해당 내용 덩어리]에 식별자를 붙인 것 , orig_elements : 청킹 전 요소들
"""


