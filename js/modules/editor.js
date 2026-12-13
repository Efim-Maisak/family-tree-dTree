export const createQuill = (selector) => {
  return new Quill(selector, {
    modules: {
      toolbar: [
        [{ header: [2, 3, 4, false] }],
        [{ align: '' }, { align: 'center' }, { align: 'right' }],
        ['bold', 'italic', 'underline'],
        ['link'],
        [{ list: 'ordered' }, { list: 'bullet' }]
      ],
    },
    formats: ['header', 'align', 'bold', 'italic', 'underline', 'link', 'list'],
    placeholder: 'Напишите больше о человеке...',
    theme: 'snow',
  });
};