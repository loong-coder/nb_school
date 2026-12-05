import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzEmptyModule } from 'ng-zorro-antd/empty';
import { NzInputModule } from 'ng-zorro-antd/input';
import { NzMessageService } from 'ng-zorro-antd/message';
import { NzModalModule } from 'ng-zorro-antd/modal';
import { NzRadioModule } from 'ng-zorro-antd/radio';
import { NzSelectModule } from 'ng-zorro-antd/select';
import { NzTableModule } from 'ng-zorro-antd/table';

import { ApiService } from '../../../core/api.service';
import { formatMillis } from '../../../core/format';
import { Page, Subject } from '../../../core/models';

@Component({
  selector: 'app-admin-subjects',
  imports: [
    FormsModule,
    NzButtonModule,
    NzEmptyModule,
    NzInputModule,
    NzModalModule,
    NzRadioModule,
    NzSelectModule,
    NzTableModule,
  ],
  templateUrl: './subjects.html',
  styleUrl: './subjects.scss',
})
export class AdminSubjectsPage implements OnInit {
  private readonly api = inject(ApiService);
  private readonly message = inject(NzMessageService);

  readonly subjects = signal<Subject[]>([]);
  readonly children = signal<Record<number, Subject[]>>({});
  readonly expanded = signal<Record<number, boolean>>({});
  readonly firstLevels = signal<Subject[]>([]);
  readonly total = signal(0);
  readonly pageNum = signal(1);
  readonly pageSize = 10;

  readonly formatMillis = formatMillis;

  queryTitle = '';
  modalVisible = false;
  modalTitle = '新增分类';
  editing = false;

  form = {
    id: null as number | null,
    subjectLevel: 1,
    firstLevel: null as number | null,
    firstLevelName: '',
    secondLevelName: '',
    sort: 0,
  };

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.api
      .post<Page<Subject>>('/subject/list', {
        title: this.queryTitle,
        pageNum: this.pageNum(),
        size: this.pageSize,
      })
      .subscribe({
        next: (page) => {
          this.subjects.set(page.list ?? []);
          this.total.set(page.total ?? 0);
          this.pageNum.set(page.pageNum ?? 1);
          this.children.set({});
          this.expanded.set({});
        },
        error: () => {
          this.subjects.set([]);
          this.total.set(0);
        },
      });
  }

  search(): void {
    this.pageNum.set(1);
    this.load();
  }

  onPage(page: number): void {
    this.pageNum.set(page);
    this.load();
  }

  toggleExpand(subject: Subject): void {
    const id = subject.id;
    const expanded = { ...this.expanded() };
    const next = !expanded[id];
    expanded[id] = next;
    this.expanded.set(expanded);

    if (next && !this.children()[id]) {
      this.api.get<Subject[]>(`/subject/querySubject/${id}`).subscribe({
        next: (items) =>
          this.children.update((current) => ({ ...current, [id]: items ?? [] })),
        error: () => this.children.update((current) => ({ ...current, [id]: [] })),
      });
    }
  }

  openAdd(): void {
    this.editing = false;
    this.modalTitle = '新增分类';
    this.form = {
      id: null,
      subjectLevel: 1,
      firstLevel: null,
      firstLevelName: '',
      secondLevelName: '',
      sort: 0,
    };
    this.loadFirstLevels();
    this.modalVisible = true;
  }

  openEdit(subject: Subject): void {
    this.editing = true;
    this.modalTitle = '修改分类';
    const level = subject.parentId === -1 ? 1 : 2;
    this.form = {
      id: subject.id,
      subjectLevel: level,
      firstLevel: level === 2 ? subject.parentId : null,
      firstLevelName: level === 1 ? subject.title : (subject.parentName ?? ''),
      secondLevelName: level === 2 ? subject.title : '',
      sort: subject.sort,
    };
    this.loadFirstLevels();
    this.modalVisible = true;
  }

  loadFirstLevels(): void {
    this.api.get<Subject[]>('/subject/queryAllFirstLevel').subscribe({
      next: (items) => this.firstLevels.set(items ?? []),
      error: () => this.firstLevels.set([]),
    });
  }

  onLevelChange(level: number): void {
    if (level === 2) {
      this.loadFirstLevels();
    }
  }

  save(): void {
    const form = this.form;
    if (form.subjectLevel === 1 && !form.firstLevelName.trim()) {
      return;
    }
    if (form.subjectLevel === 2 && (!form.firstLevel || !form.secondLevelName.trim())) {
      return;
    }

    const payload: Record<string, unknown> = {
      subjectLevel: form.subjectLevel,
      firstLevel: form.firstLevel,
      firstLevelName: form.firstLevelName,
      secondLevelName: form.secondLevelName,
      sort: form.sort,
    };
    if (form.id !== null) {
      payload['id'] = form.id;
    }

    this.api.post<boolean>('/subject/saveOrUpdate', payload).subscribe({
      next: () => {
        this.modalVisible = false;
        this.message.success(form.id !== null ? '修改成功' : '新增成功');
        this.children.set({});
        this.expanded.set({});
        this.load();
      },
      error: () => undefined,
    });
  }
}
